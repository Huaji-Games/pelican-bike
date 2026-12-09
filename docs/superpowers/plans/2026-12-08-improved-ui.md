# 合并改进1指定四项 Implementation Plan

Goal: 按用户截图采用改进1的首页/大厅/结算、鹈鹕自行车造型、队友操作指示和直接车速驱动。
Architecture: 基于v0.1.6保留SvelteKit、权威Matter跳跃旋转、重连修复、沙滩森林与动态追赶者、300内红色警示。仅合并用户指定项目。

- [x] 更新驱动和队友状态测试，先确认旧实现不能满足。
- [x] 拷入指定界面及其字体/动画组件；保留会话修复，合并HUD和角色活动快照。
- [x] 直接车速驱动替代扭矩驱动；保留跳跃、旋转和落地锁。
- [x] 仅采用改进1的鹈鹕与车架绘制，叠加已有身体姿态与戳地动画。
- [x] 回归、类型检查、构建、三客户端通关及浏览器界面检查；另存v0.1.7。

Validation: 34tests pass, Svelte0errors0warnings, production build, static routes and socket smoke17.5s0crash pass. Browser checks confirmed new home/lobby/rider/HUD/result; live UI17.8s100%0crash, rematch and leave return correctly. Independent review found head fill offset; fixed outline/fill synchronization and rebuilt.
