# openHAB
An openHAB client for Pebble watches.

The app runs on all Pebble watches, including Pebble 2 Duo, Pebble Time 2 and Pebble Round 2.

## Configuration
After installing the application on your Pebble via the Pebble app on your phone,
open the settings of the openHAB app there to enter the necessary information below.

The Pebble app asks whether openHAB may access your local network, the internet and the
microphone. Without network access, the app reports that the network is blocked. You can change
the permissions in the Pebble app later on. The microphone is only used for voice commands.

### Local URL
This is the URL that you use to contact your openHAB server when within your home
network (i.e. behind your firewall), e.g. `http://openhab.local:8080`.

If neither a server nor an API token or local login is set, the app looks for a server at
`http://openhab.local:8080` and `http://openhabian.local:8080` when it starts, and saves the one
it finds here. Phones resolve these names through mDNS. Servers with another host name can't be
found, because watch apps can't browse for mDNS services. If there is none, the watch offers to
scan the network or to use the public demo server at https://demo.openhab.org.

The scan asks every address of your home network for openHAB on port 8080. Watch apps don't know
the address of the phone, so the app first looks for a router at the usual addresses (ending in .1
or .254) of 192.168.0.x to 192.168.255.x and a few other networks. If that doesn't lead to a server, it
scans 192.168.0.x, 192.168.1.x, 192.168.178.x, 192.168.2.x and 10.0.0.x. The guest network of
FRITZ!Box routers (192.168.179.x) is left out.

### Remote URL
This is the URL that you use to contact your openHAB server when you are away from
your home, e.g. https://home.myopenhab.org. It is used if the local URL can't be reached.
This connection should be secured with SSL (i.e. https://, which is the default) and authentication. If you
don't plan to access your server from the Internet, this field can be left blank.
For myopenHAB, it is enough to enter the remote username and password. The app then uses
https://home.myopenhab.org.

### Sitemap
If you have more than one sitemap, the watch asks which one to open and saves your choice in this
field, so it only asks again if your server doesn't have this sitemap any more. To open another one,
choose it here. The list contains the sitemaps that the app has found on your server. Before the app
has connected to a server for the first time, you can enter the name or label of a sitemap instead.

### API token
By default, openHAB allows access to sitemaps and items without a login, and this field
can be left blank. Otherwise, [create an API token](https://www.openhab.org/docs/configuration/apitokens.html)
and enter it here. It is used for both the local and the remote URL.

### Remote username and password
The login for the remote URL. For myopenHAB, this is your email address and password.

### Local username and password
Only needed if your local server or a reverse proxy in front of it requires basic
authentication. openHAB itself doesn't accept it unless you enable it.

### Share with other apps
Off by default. See [Use openHAB in other watchfaces and apps](#use-openhab-in-other-watchfaces-and-apps).

### Accept commands from other apps
Off by default. Other apps can then send any sentence to openHAB. See
[Use openHAB in other watchfaces and apps](#use-openhab-in-other-watchfaces-and-apps).

### Colors
Light, dark, or black on white, which is the easiest to read on some displays.

### Language
The app and its settings use the language of the Pebble app on your phone: English, Dutch, French,
German, Italian, Polish, Portuguese or Spanish. For other languages, they are in English.

## Usage
* SELECT opens a page or changes an item: it toggles switches, dimmers and colors, and opens a
  list for mappings and selections.
* Setpoints and sliders open a window in which UP and DOWN change the value by one step, or by ten
  steps if you hold the button. SELECT turns a dimmer on or off. The step of a dimmer is 10 % unless
  the sitemap has another one, e.g. `Slider item=Light step=5`.
* Color pickers work like dimmers, and change the brightness.
* Rollershutters open a window with UP, STOP (SELECT) and DOWN.
* Hold SELECT on a page to send a [voice command](#voice-commands).
* Pages update themselves every 3 seconds while they are open, and every 10 seconds if nothing has
  changed for two minutes. If the server can't be reached any more, they try the other URL.

### Voice commands
Hold SELECT on a page and speak. This needs a watch with a microphone, i.e. any except the original
Pebble and Pebble Steel. If there is an item with the name `VoiceCommand`, voice commands are sent to it, so that your rules
can handle them. Otherwise, they are sent to the default human language interpreter, which you can
choose in the voice settings of openHAB. The watch shows its answer. Don't choose the rule-based
interpreter unless its item exists, as it doesn't report an error in this case.

## Use openHAB in other watchfaces and apps
The app contains a [plugin](https://developer.repebble.com/guides/plugins/preview/) for the Pebble app
2.0 or later. If you turn on *Share with other apps* in the settings, other watchfaces and apps, and the
Index assistant, can use your openHAB without setting up the server again. The Pebble app lets you decide
which apps may do so.

The plugin finds your devices in the [semantic model](https://www.openhab.org/docs/tutorial/model.html).
Items that aren't part of it are not shared.

| Source | Content |
| --- | --- |
| `home/light` | Each light: `name`, `on` and `brightness`. This is equipment of the class Light Source, and control points with the property Light. |
| `home/room_lights` | The same for all lights of a location together |
| `home/home_lights` | The same for all lights |
| `home/sensor` | Measurement, status and alarm points, and equipment that is a single contact or number item: `name`, `room`, `value` and `kind`, e.g. `temperature` |

The actions `set_on`, `toggle` and `set_brightness` control a light, a location or, with the id `home`, all
lights. They can't control other equipment. Sources and actions work like those of the Hue plugin for Pebble.

The action `ask` sends a command or question in natural language, its argument `text`, to openHAB and returns
the answer. It works like the [voice commands](#voice-commands) on the watch: if there is an item with the name
`VoiceCommand`, the text is sent to it and there is no answer. Otherwise, the default human language interpreter
answers. This way, other apps can control everything that the interpreter can, regardless of the semantic model.
You therefore have to turn it on separately, with *Accept commands from other apps*, and allow each
app that wants to use it in the Pebble app. Once you have allowed Index to use the plugin, it can use this action too.
The phone gives up if openHAB doesn't answer within 20 seconds.

If you have both a local and a remote URL, the plugin uses the server that answers first.

## Development
Install the [Pebble SDK](https://developer.repebble.com/sdk/), then build the app and run it
in an emulator:

```
pebble build
pebble install --emulator emery
```

The tests need Node.js 20 or later:

```
node --test test/*.test.js
```

The translations are in `src/js/locales`. To add a language, copy one of the files, translate the
texts on the right, and add it to `src/js/i18n.js`. Watches can't show Cyrillic, Greek or Asian
letters unless the user has installed a language pack.

The app is written in JavaScript, using the [Pebble.js](https://github.com/pebble/pebblejs)
framework. Pebble.js is no longer maintained, so a copy of it (commit `78f2e10`) is part of
this repository, with changes to support current watches and phone apps:

* The files of the openHAB app are the ones directly in `src/js`, except for `loader.js` and `main.js`,
  and the ones in `src/js/locales`.
* The parts of Pebble.js that the app doesn't use have been removed, for example timeline, wakeup,
  accelerometer, vibration, animations, shapes, images within windows and custom fonts.
* The watch (`src/simply`) and the phone (`src/js/ui/simply-pebble.js`) exchange numbered commands. The
  order in `simply_msg_commands.h` must match `CommandPackets` in `simply-pebble.js`.
* All other files in `src` and the `wscript` belong to Pebble.js. See [its license](src/PEBBLEJS-LICENSE).

The plugin is in the folder `plugin`. The phone runs it separately from the app, so the build creates a script
of its own for it, together with the modules listed in the `wscript`. The `plugin` block in `appinfo.json`
declares what it offers. The phone drops everything that isn't declared there.

The `uuid` in `appinfo.json` identifies the app in the Pebble appstore and must not be changed.

## Community: How to Get Involved

As any good open source project, the openHAB Pebble application welcomes community 
participation in the project. Read more in the [how to contribute](CONTRIBUTING.md) 
guide.

In case of problems or questions, please refer to the [openHAB Pebble application issue 
tracker](https://github.com/openhab/openhab-pebble/issues).

## Trademark Disclaimer

Product names, logos, brands and other trademarks referred to within the openHAB
Pebble application website are the property of their respective trademark holders. 
These trademark holders are not affiliated with the openHAB Pebble application or 
our website. They do not sponsor or endorse our materials.  In particular, the 
openHAB Pebble application is an independent software program and has not been 
authorized, sponsored, or otherwise approved by Pebble Technology Corp. 'Pebble' 
is a registered trademark of Pebble Technology Corp.

## History
This application was inspired by the PebbleHAB app written by Alex Bartis
(www.alexbartis.com)
