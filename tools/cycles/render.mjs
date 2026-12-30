// User-invoked GPU run. The exporter and checks never launch Blender.
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { exportView, options } from './export.mjs'

const {directory,file} = exportView(options(process.argv.slice(2)))
const result = spawnSync(process.env.BLENDER || 'blender',[
  '-b','--factory-startup','--python-exit-code','1','-P',join(directory,'cycles_renderer.py'),
  '--',directory,file
],{stdio:'inherit',windowsHide:true})
if (result.error) throw result.error
process.exitCode = result.status ?? 1
