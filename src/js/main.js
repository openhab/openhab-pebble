/*
 * This is the main PebbleJS file. You do not need to modify this file unless
 * you want to change the way PebbleJS starts, the script it runs or the libraries
 * it loads.
 *
 * By default, this will run app.js
 */

Pebble.addEventListener('ready', function(e) {
  // Catch and log the errors in event handlers
  require('safe');

  // Initialize the Pebble protocol
  require('ui/simply-pebble.js').init();

  // Load local file
  require('./app');
});
