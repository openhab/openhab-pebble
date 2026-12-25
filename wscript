import json
import os

from waflib.Configure import conf

top = '.'
out = 'build'

# the script that the "plugin" block of appinfo.json names
PLUGIN_TARGET = out + '/plugin.js'
PLUGIN_SHARED_MODULES = ['loader.js', 'base64.js', 'label.js', 'number.js', 'server.js']


def options(ctx):
    ctx.load('pebble_sdk')


def configure(ctx):
    # the SDK checks that the script of the plugin exists
    ctx.write_plugin()
    ctx.load('pebble_sdk')

    for platform in ctx.env.TARGET_PLATFORMS:
        ctx.configure_platform(platform)


def build(ctx):
    ctx.load('pebble_sdk')

    ctx.write_plugin()

    binaries = []
    js_target = ctx.concat_javascript(js_path='src/js')

    for platform in ctx.env.TARGET_PLATFORMS:
        ctx.build_platform(platform, binaries=binaries)

    ctx.pbl_bundle(binaries=binaries, js=js_target)


@conf
def configure_platform(ctx, platform):
    ctx.setenv(platform, ctx.all_envs[platform])

    cflags = ctx.env.CFLAGS
    cflags = [x for x in cflags if not x.startswith('-std=')]
    cflags.extend(['-std=c11',
                   '-fms-extensions',
                   '-Wno-address',
                   '-Wno-type-limits',
                   '-Wno-missing-field-initializers'])

    ctx.env.CFLAGS = cflags


@conf
def build_platform(ctx, platform, binaries):
    ctx.set_env(ctx.all_envs[platform])

    app_elf = '{}/pebble-app.elf'.format(ctx.env.BUILD_DIR)
    ctx.pbl_program(source=ctx.path.ant_glob('src/**/*.c'),
                    target=app_elf)

    binaries.append({'platform': platform, 'app_elf': app_elf})


def bundle_javascript(files, main):
    """Returns a script that runs a module. The files are tuples of a module path and a file name."""
    LOADER_PATH = "loader.js"
    LOADER_TEMPLATE = ("__loader.define({relpath}, {lineno}, " +
                       "function(exports, module, require) {{\n{body}\n}});")
    JSON_TEMPLATE = "module.exports = {body};"

    sources = []
    for relpath, filename in files:
        with open(filename, 'r', encoding='utf-8') as f:
            body = f.read()
        if relpath.endswith('.json'):
            body = JSON_TEMPLATE.format(body=body)

        if relpath == LOADER_PATH:
            sources.insert(0, body)
        else:
            sources.append({'relpath': relpath, 'body': body})

    sources.append('__loader.require({});'.format(json.dumps(main)))

    script = ''
    lineno = 1
    for source in sources:
        if type(source) is dict:
            body = LOADER_TEMPLATE.format(relpath=json.dumps(source['relpath']),
                                          lineno=lineno,
                                          body=source['body'])
        else:
            body = source
        script += body + '\n'
        lineno += body.count('\n') + 1
    return script


@conf
def write_plugin(ctx):
    """Bundles the plugin with the modules that it shares with the app. This isn't a task, as the
    SDK looks for the file before it runs any."""
    files = [(name, 'src/js/' + name) for name in PLUGIN_SHARED_MODULES]
    files += [(name, 'plugin/' + name) for name in sorted(os.listdir('plugin'))
              if name.endswith('.js')]
    files.append(('appinfo.json', 'appinfo.json'))
    os.makedirs(out, exist_ok=True)
    with open(PLUGIN_TARGET, 'w', encoding='utf-8') as f:
        f.write(bundle_javascript(files, 'plugin'))


@conf
def concat_javascript(ctx, js_path=None):
    js_nodes = (ctx.path.ant_glob(js_path + '/**/*.js') +
                ctx.path.ant_glob(js_path + '/**/*.json'))

    if not js_nodes:
        return []

    def concat_javascript_task(task):
        files = [(os.path.relpath(node.abspath(), js_path), node.abspath())
                 for node in task.inputs]
        files.append(('appinfo.json', 'appinfo.json'))
        with open(task.outputs[0].abspath(), 'w', encoding='utf-8') as f:
            f.write(bundle_javascript(files, 'main'))

    js_target = ctx.path.make_node('build/src/js/pebble-js-app.js')

    ctx(rule=concat_javascript_task,
        source=js_nodes,
        target=js_target)

    return js_target

# vim:filetype=python
