
/*==========================================================================
  Purpose: Seed the default administrator account

  Default admin account:
    Username: admin
    User type: Administrator
    Email: NULL
    Password: password (hashed) - CHANGE THIS PASSWORD IMMEDIATELY!!!!!
==========================================================================*/
INSERT INTO USERS (USERNAME, USER_TYPE, USER_EMAIL, ENABLED, PASSWORD_HASH, ALLOWED_APP_REALMS)
VALUES ('admin', 'Administrator', NULL, 1, '$2y$10$nGw/5B8eK6d8ngyN9rMvWeVdfp27amcuHQJsljLnGEzwajp9BHoku', 'internal,public');