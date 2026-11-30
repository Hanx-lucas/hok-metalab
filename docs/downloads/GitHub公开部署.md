# GitHub Pages公开部署

项目已发布为公开GitHub仓库中的静态网站。页面不依赖本机4173端口，读者可直接用公开HTTPS链接访问。

- 公开网站：[HoK MetaLab](https://hanx-lucas.github.io/hok-metalab/)
- 仓库：[Hanx-lucas/hok-metalab](https://github.com/Hanx-lucas/hok-metalab)
- 赛事报告：[逐届赛事变化与模型验证](https://hanx-lucas.github.io/hok-metalab/reports/index.html)
- 首次上线：2026-10-11；GitHub Pages已返回built状态。后续推送main分支将重新发布，可能需要短暂等待。

## 发布内容

- `docs/index.html`与内容寻址JSON：综合、赛事、日常三维榜单。
- `docs/reports/`：逐届赛事变化、结论与模型验证。
- `docs/downloads/`：计算标准、公开数据CSV、来源清单与PDF。
- Python分析源码、测试、匿名公开原始响应、页面内容源码和参考归属。

本期榜通过 GitHub Actions 每日尝试更新 docs/current.json，校验失败时继续提供上一版。网页程序随发布构建，历史实验室 archive.html 和历史报告沿用冻结快照。

## 技术方式

1. `python scripts/build_web.py`输出完成状态的静态网站与离线包。
2. `python scripts/stage_github_pages.py`按明确清单生成`output/github-pages-repository/`，并检验HTML及JSON快照SHA-256。
3. 在该目录初始化Git并推送到自己的公开仓库。
4. 仓库Settings → Pages → Deploy from a branch → main → `/docs`。`.nojekyll`用于直接发布静态文件。

普通访客不需要安装Python、Node、Codex或登录。网页只读取随发布包提供的JSON快照；第三方源站波动不会直接影响已发布页面。

## 归属与数据口径

赛事数据来自腾讯公开汇总；日常来自苏苏助手公开整理，尚未与营地官方数据对账；当前目录英雄头像和赵云原画版权归腾讯。所有非官方评级及观察日期在网页中标明。营地私人授权、服务日志、原简历以及电脑配置不纳入发布目录。
