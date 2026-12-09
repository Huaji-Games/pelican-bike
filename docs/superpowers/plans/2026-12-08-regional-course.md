# 地域关卡与背景循环 Implementation Plan

Goal: 提高路线难度，用沙滩和森林各自的障碍/陷阱建立不同节奏，背景采用真实缓存帧循环。
Architecture: 沿用现有三角色/物理/界面；服务器统一计算陷阱周期与碰撞后果，客户端按同一计时显示。背景12帧8fps缓存图层，避免每帧重绘整幅背景。

Design: 赛道延长至18000，前半沙滩后半森林，中点45%–55%混合；沟壑逐渐变宽至180，障碍穿插在可落地恢复的间距；沙滩礁石/漂流木/周期冲岸浪，森林树根/倒木/荆棘。陷阱造成减速与失衡，起跳可越过。保留1000追赶距离及275→375速度。

- [x] 地图布局、地域类型、陷阱周期与命中效果测试；实际三角色整关解法。
- [x] shared协议和周期函数、地图、服务端陷阱。
- [x] 地域障碍绘制、陷阱预警/生效动画、HUD命中反馈与沟壑标识。
- [x] 沙滩/森林12帧循环层，平滑过渡及resize/销毁清理。
- [x] 测试/构建/联机通关/实机检查，另存v0.1.8。

Validation: 41tests pass in delivered Desktop folder; typecheck0errors0warnings; build/staticroutes pass. Real socket run45.4s0crash; browser run45.4s100%0crash, beach loops andforest leaves/ferns/traps visibly checked at28.6s. Reviewer found no blocking defects; its latency concern addressed by earlier reef/gap takeoff targets and real socket/browser checks.
