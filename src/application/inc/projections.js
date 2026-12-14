/**
 * ##############################################################################
 * ------------------------------------------------------------------------------
 * ------------------------------------------------------------------------------
 * ------------------------------------------------------------------------------
 *
 *          File: projections.js
 *       Creator: Volker Schunicht
 *       Purpose: 
 *	    Required: 
 *       Changes: 2024-10-29 Peter Spry, Adding BC's UTM zones.
 *		   Notes: Houses the EPSG's not commonly defined within proj4.
 *
 * ------------------------------------------------------------------------------
 * ------------------------------------------------------------------------------
 * ------------------------------------------------------------------------------
 * ##############################################################################
 */

/**
 * Define all of the additional projections required for OMBC
 */
proj4.defs([["EPSG:3005", "+proj=aea +lat_1=50 +lat_2=58.5 +lat_0=45 +lon_0=-126 +x_0=1000000 +y_0=0 +ellps=GRS80 +datum=NAD83 +units=m +no_defs"],["EPSG:26907", "+proj=utm +zone=7 +ellps=GRS80 +datum=NAD83 +units=m +no_defs"],["EPSG:26908", "+proj=utm +zone=8 +ellps=GRS80 +datum=NAD83 +units=m +no_defs"],["EPSG:26909", "+proj=utm +zone=9 +ellps=GRS80 +datum=NAD83 +units=m +no_defs"],["EPSG:26910", "+proj=utm +zone=10 +ellps=GRS80 +datum=NAD83 +units=m +no_defs"],["EPSG:26911", "+proj=utm +zone=11 +ellps=GRS80 +datum=NAD83 +units=m +no_defs"]]);

// NAD83(CSRS) / UTM zone 10N, used by GeoTIFFs in British Columbia.
proj4.defs("EPSG:3157", "+proj=utm +zone=10 +ellps=GRS80 +towgs84=-0.991,1.9072,0.5129,-1.25033e-07,-4.6785e-08,-5.6529e-08,0 +units=m +no_defs +type=crs");

// NAD83 / Canada Atlas Lambert, advertised by NRCan's Canadian wildfire WFS.
proj4.defs("EPSG:3978", "+proj=lcc +lat_1=49 +lat_2=77 +lat_0=49 +lon_0=-95 +x_0=0 +y_0=0 +datum=NAD83 +units=m +no_defs");
proj4.defs("urn:ogc:def:crs:EPSG::3978", proj4.defs("EPSG:3978"));

/**
 * Register the above projections with OpenLayers
 */
ol.proj.proj4.register(proj4);