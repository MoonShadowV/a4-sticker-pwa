# ARCHITECTURE.md — 手帐 A4 贴纸排版 PWA（爱普生 L8168 专属版）

本文档面向后续接手维护或扩展本项目的 Agent。

## 1. 产品定位与硬约束
- **用户工作流**：在 **iPhone Safari（PWA 添加到主屏幕，完全离线）** 完成「选照片 → 排版微调 → 导出高清 A4 图片」全部流程，再通过 AirDrop / 相册发回 Mac 用 Wi-Fi 连接 **爱普生 L8168** 打印。
- **绝不走 PDF / `window.print()`**：成品必须是纯净的 A4 图像（默认高质量 JPG，可选无损 PNG），严禁添加页眉、页脚或浏览器打印按钮。
- **完全前端本地处理**：零后端服务，零云端上传，部署在 **GitHub Pages（HTTPS 纯静态）**。

## 2. 爱普生 L8168 硬件适配参数
- **6 色 Claria ET Premium 照片一体机**（海外同构 L8160 / ET-8500），硬件分辨率 `5760 × 1440 dpi`。
- **推荐图像输入分辨率**：
  - `360 PPI`（默认首选）：A4 精确像素 `2976 × 4209 px`（总面积 `12,525,984 px`，低于 iOS Safari 单 Canvas `16,777,216 px` 硬上限）。
  - `300 PPI`（省内存/快速备选）：A4 精确像素 `2480 × 3508 px`。
- **边距模式**（见 `src/core/printerProfiles.ts`）：
  - `l8168-3mm`（默认）：四边 `3 mm` 物理最小边距，有效排版区 `204 × 291 mm`，关闭无边距 1:1 精准打印。
  - `l8168-borderless`：四边自动预留 `4.5 mm` 防驱动无边距外扩安全区。
  - `custom`：`0–15 mm` 可调。

## 3. 五层工程架构
1. **交互与状态层**（`src/App.tsx`, `src/components/*`）
   - React + TypeScript + Tailwind CSS，移动端竖屏优先，采用「**常驻 A4 实时画布 + 横向缩略图条 + 底部非模态半屏抽屉（`照片 / 尺寸 / 版式 / 打印`）**」三层结构，避免盲调与页面跳动。
   - 桌面端为「左侧居中大视野画布 + 右侧 4 标签紧凑面板」。
   - **去黑话与公开隐私规范**：主界面面向普通用户，不展示 `MozJPEG`/`Lanczos3`/`WASM`/`ICC` 等工程术语；仓库严禁出现本机路径、用户名、局域网 IP 或统计脚本。
   - **防误触**：删除单张与清空草稿均提供 5 秒「撤销」恢复（延迟 `URL.revokeObjectURL` 与 IndexedDB 删除直到撤销窗口结束）。
   - **一键塞满页**：末页仅溢出 1～3 张时，调用 `findFitFewerPagesAdjustment` 提供一键微缩塞入上一页。
   - `PagePreview` 只渲染 `320px` 缩略图，严禁把 48MP 原图挂进 DOM；所有帮助说明收纳在 `HelpModal` 中。
2. **本地持久化层**（`src/core/draftStore.ts` + `localStorage`）
   - IndexedDB 持久化选中照片 `Blob` 与单张微调参数，防止 iOS 切后台杀进程丢失草稿。
3. **纯计算领域层**（`src/core/printerProfiles.ts`, `src/core/layoutEngine.ts`）
   - 零浏览器依赖，可直接由 Vitest 执行单元测试。
   - 支持两种排布算法：`maxrects`（2D 紧凑混排，适合剪刀）与 `shelf`（齐行排布，适合裁纸刀通刀切）。
   - 自动计算每张照片实际印刷 `effectivePpi`，`< 180 PPI` 给出偏糊提醒。
4. **图像出片管线层**（`src/core/exportManager.ts`, `src/core/imagePipeline.worker.ts`, `src/core/imageFilters.ts`, `src/core/binaryMetadata.ts`, `src/core/exifDate.ts`）
   - 主线程每次仅解码 **1 张原图**（借力 Apple ImageIO 原生解码 HEIC、自动扶正 EXIF、通过 `colorSpace: 'srgb'` 将 Display P3 准确转成 sRGB），若原图超过目标 `2.5×` 则预降到 `2×` 中间尺寸，提取 `ImageData` 后**立即 `bitmap.close()` 并将临时 Canvas 缩回 `1×1`**。
   - Web Worker 内使用单线程 WASM（**严禁引入强依赖 `SharedArrayBuffer` / `COOP/COEP` 的库**，因为 GitHub Pages 不支持自定义响应头）：
     - `@jsquash/resize`：`method: 'lanczos3', linearRGB: true, premultiply: true`
     - `applyShadowLift`（哑光贴纸暗部补偿）+ `applyUnsharpMask`（打印输出锐化）+ `rotateRgba`（无损像素旋转）+ `blitStickerToPage`（写入唯一 `Uint8ClampedArray` 页面缓冲 + 白边/裁剪线/可选 EXIF 日期角标）
     - `@jsquash/jpeg`（MozJPEG）：`quality: 94`, `chroma_subsample: 1` (4:4:4), `auto_subsample: false`, `trellis_multipass: true`, `optimize_coding: true`, `baseline: true`
     - `injectJpegMetadata` / `injectPngMetadata`：写入真实物理 **360/300 DPI** 元数据与标准 **sRGB IEC61966-2.1 ICC Profile**（来自 `src/core/srgbIcc.ts`）。
5. **分发与离线层**（`vite.config.ts`, `.github/workflows/deploy.yml`）
   - `vite-plugin-pwa` 使用 `registerType: 'prompt'`（严禁盲目 `skipWaiting()`，防 iOS 无限重载）。
   - Workbox `globPatterns` 显式包含 `wasm`，保证 `@jsquash` `.wasm` 文件完全离线可用。
   - `VITE_BASE_PATH` 适配 GitHub Pages `/<repo>/` 子路径。

## 4. iOS Safari 关键红线（修改代码前必读）
- **禁止**引入需要 `COOP/COEP` (`SharedArrayBuffer`) 的依赖（如多线程 `wasm-vips`）。
- **禁止**使用 `WebAssembly.instantiateStreaming` 作为唯一加载路径：保留 `fetch(wasmUrl).then(r => r.arrayBuffer()).then(WebAssembly.compile)` 模式。
- **禁止**在 DOM 中同时挂入多张原图或创建多张全尺寸 `<canvas>`。
- **禁止**移除 `injectJpegMetadata` / `injectPngMetadata`，否则 macOS 预览与爱普生驱动会把图片当 72 DPI 乱缩放。
- **禁止**把 `<input type="file">` 改成 `display: none` / `hidden` 属性，保留离屏可见写法确保所有 iOS 版本稳定弹出「照片图库」。

## 5. 开发、测试与部署命令
```bash
npm install
npm run typecheck    # TypeScript 严格类型检查
npm test             # Vitest 单元测试（排版/边界/DPI字节/滤镜）
npm run build        # 本地构建
VITE_BASE_PATH="/a4-sticker-pwa/" npm run build  # GitHub Pages 子路径构建
```
推送到 `main` 分支后，`.github/workflows/deploy.yml` 会自动执行 `typecheck → test → build → Deploy to GitHub Pages`。
