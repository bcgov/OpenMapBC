# Apache & PHP on Debian
FROM php:8.4-apache-bookworm

# Install system packages and PHP extension build dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    ca-certificates \
    gnupg \
    unixodbc \
    unixodbc-dev \
    autoconf \
    g++ \
    gcc \
    make \
    pkg-config \
    re2c \
    && rm -rf /var/lib/apt/lists/*

# Add Microsoft's package repository
RUN curl -fsSL https://packages.microsoft.com/keys/microsoft.asc \
    | gpg --dearmor -o /usr/share/keyrings/microsoft-prod.gpg \
    && echo "deb [arch=amd64,arm64 signed-by=/usr/share/keyrings/microsoft-prod.gpg] https://packages.microsoft.com/debian/12/prod bookworm main" \
    > /etc/apt/sources.list.d/mssql-release.list

# Install Microsoft ODBC Driver 18
RUN apt-get update \
    && ACCEPT_EULA=Y apt-get install -y --no-install-recommends msodbcsql18 \
    && rm -rf /var/lib/apt/lists/*

# Install PHP Installer for Extensions (PIE)
RUN curl -fsSL \
    https://github.com/php/pie/releases/latest/download/pie.phar \
    -o /usr/local/bin/pie \
    && chmod +x /usr/local/bin/pie

# Install Microsoft SQL Server PHP drivers
RUN pie install microsoft/sqlsrv:5.14.0 \
    && pie install microsoft/pdo_sqlsrv:5.14.0

# Enable Apache rewrite, remote IP, compression, and response headers
RUN a2enmod rewrite remoteip deflate headers

# Configure Apache to listen on port 8080
RUN sed -i 's/^Listen 80$/Listen 8080/' /etc/apache2/ports.conf

# Copy OpenMapBC application
COPY src/ /var/www/html/

# Create empty configuration dir in web root
RUN mkdir -p /var/www/html/configuration

# Copy Apache and PHP configuration
COPY compose/web/apache.conf /etc/apache2/sites-available/000-default.conf
COPY compose/web/php.ini /usr/local/etc/php/conf.d/openmapbc.ini

# Prepare directories for OpenShift
RUN mkdir -p /var/run/apache2 \
             /var/lock/apache2 \
             /var/log/apache2 \
             /opt/app/config \
    && chgrp -R 0 /var/www/html \
                   /var/run/apache2 \
                   /var/lock/apache2 \
                   /var/log/apache2 \
                   /opt/app \
    && chmod -R g=u /var/www/html \
                    /var/run/apache2 \
                    /var/lock/apache2 \
                    /var/log/apache2 \
                    /opt/app

ENV APACHE_RUN_DIR=/var/run/apache2
ENV APACHE_LOCK_DIR=/var/lock/apache2
ENV APACHE_LOG_DIR=/var/log/apache2

# Validate PHP extensions and Apache configuration during build
RUN php --ri sqlsrv \
    && php --ri pdo_sqlsrv \
    && apache2ctl configtest

EXPOSE 8080

CMD ["apache2-foreground"]
