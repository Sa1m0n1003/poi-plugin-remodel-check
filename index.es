/*
  改造材料检查 —— poi 插件入口

  poi 会调用 pluginDidLoad / pluginWillUnload，
  并把 reactClass 渲染成插件窗口（windowMode = true 时是独立窗口）。
*/
import { RemodelCheck as reactClass } from './ui'

const pluginDidLoad = () => {}

const pluginWillUnload = () => {}

const windowMode = true

export {
  pluginDidLoad,
  pluginWillUnload,
  reactClass,
  windowMode,
}
