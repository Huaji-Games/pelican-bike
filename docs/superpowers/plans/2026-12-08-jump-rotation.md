# 跳跃与旋转联动 Implementation Plan

Goal: 根据桌面设计文档第2、8、12节建立速度、起跳、旋转和落地的联动。
Architecture: 保留 SvelteKit + Phaser + 服务端 Matter 权威物理，固定60Hz。
Spec: C:/Users/lenovo/Desktop/新建 Microsoft Word 文档.docx

- [ ] 真实仿真测试：惯性、空中踩踏不加速、无支撑不跳、冲量带旋转、空中前后倾方向与角速度限制、落地恢复。
- [ ] simulation.ts/config.ts：接地牵引及阻力取代速度覆盖；前方等效冲量；有限姿态控制、弱自动回正；落地后才允许再次起跳。
- [ ] shared types、HUD、GameScene：传输接地/效率/身体倾斜，起跳伸脖戳地与姿态提示。
- [ ] 测试、类型检查、构建、关卡可达性检查；另存桌面v0.1.5。

Constraints: 追赶初始距离1000、速度275→375，海滩森林过渡与动画保留；不迁移框架，不增加设计文档P2机制。
Review focus: 极端角度无凭空跳跃；落地接触容错；断崖不能踩踏飞行；重置清空物理量；跳跃不添加固定水平速度。

Implementation record: rear-wheel torque drives through tyre friction; body inertia estimates include axle offsets; pose support uses actual segment intersection. Jump velocity7 Matter units/frame gives about0.8s airtime. Gap140 allows early network-aware launches. 32 tests pass; coordinated network smoke19.3s0crash.
