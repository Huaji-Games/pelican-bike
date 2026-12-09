# 高障碍、陡坡与落地翻车 Implementation Plan

Goal: 障碍明显增高，新增多组上坡/坡顶/陡降；全速冲坡会失控，提前松开踩踏和正确姿态可安全通过。
Architecture: 保留v018界面、地域陷阱、循环背景和跳跃旋转。接地改为沿地形法线判断以支持陡坡；加入下坡重力增速、持续超速前倾负载、真实落地冲击和头部触地判定，并在HUD显示风险/翻车原因。

- [x] 更高障碍、陡坡密度和高速/低速实际坡道仿真测试。
- [x] simulation/config/shared：法线接地、下坡加速与失控/落地判定；保留空中旋转和非二段跳。
- [x] 调整地图坡组和障碍到可达位置，新增坡前减速标识/落地姿态提示。
- [x] 原全程踩踏测试队友需失败；会减速的配合解法可复现通关。
- [x] 回归、构建、联机和实机检查；另存v019。

Validation: delivered folder47tests pass; typecheck0errors0warnings; production build pass. Coordinated braking socket run50.1s0crash. Browser full-pedal comparison crashesfirstdescent at6.0s with explicitoverspeedcause. Camera follows highcrests. Fixed observed finish furthestprogress rollback with red/green regression. Independent review found no important defects.
