import json
import os

from waflib.Configure import conf

top = '.'
out = 'build'


def options(ctx):
    ctx.load('pebble_sdk')


def configure(ctx):
    ctx.load('pebble_sdk')

    for platform in ctx.env.TARGET_PLATFORMS:
        ctx.configure_platform(platform)


def build(ctx):
    ctx.load('pebble_sdk')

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


@conf
def concat_javascript(ctx, js_path=None):
    js_nodes = (ctx.path.ant_glob(js_path + '/**/*.js') +
                ctx.path.ant_glob(js_path + '/**/*.json'))

    if not js_nodes:
        return []

    def concat_javascript_task(task):
        LOADER_PATH = "loader.js"
        LOADER_TEMPLATE = ("__loader.define({relpath}, {lineno}, " +
                           "function(exports, module, require) {{\n{body}\n}});")
        JSON_TEMPLATE = "module.exports = {body};"
        APPINFO_PATH = "appinfo.json"

        def loader_translate(source, lineno):
            return LOADER_TEMPLATE.format(
                relpath=json.dumps(source['relpath']),
                lineno=lineno,
                body=source['body'])

        sources = []
        for node in task.inputs:
            relpath = os.path.relpath(node.abspath(), js_path)
            with open(node.abspath(), 'r', encoding='utf-8') as f:
                body = f.read()
                if relpath.endswith('.json'):
                    body = JSON_TEMPLATE.format(body=body)

                if relpath == LOADER_PATH:
                    sources.insert(0, body)
                else:
                    sources.append({'relpath': relpath, 'body': body})

        with open(APPINFO_PATH, 'r', encoding='utf-8') as f:
            body = JSON_TEMPLATE.format(body=f.read())
            sources.append({'relpath': APPINFO_PATH, 'body': body})

        sources.append('__loader.require("main");')

        with open(task.outputs[0].abspath(), 'w', encoding='utf-8') as f:
            lineno = 1
            for source in sources:
                if type(source) is dict:
                    body = loader_translate(source, lineno)
                else:
                    body = source
                f.write(body + '\n')
                lineno += body.count('\n') + 1

    js_target = ctx.path.make_node('build/src/js/pebble-js-app.js')

    ctx(rule=concat_javascript_task,
        source=js_nodes,
        target=js_target)

    return js_target

# vim:filetype=python
