# 腕部事件回放

安全演示使用 [WEDA-FALL](https://github.com/joaojtmarques/WEDA-FALL) 的两段公开记录。两条原始信号均来自 Fitbit Sense，参与者在软垫上模拟了跌倒。应用只离线回放这些片段，没有连接佩戴者或急救机构。

数据和本项目截取、重采样后的数据按 [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/) 提供。请在使用回放截图、视频和数据的作品中保留数据集名称、许可证和论文署名。

> J. Marques and P. Moreno, [Online Fall Detection Using Wrist Devices](https://doi.org/10.3390/s23031146), *Sensors*, 23(3), 1146, 2023.

## 来源和处理

固定使用仓库版本 `39e3eff7c8dbd9d114ae59bbd0d9656932cd3576`。选择同一参与者的两段记录，避免把不同人的差异误当作不同活动的差异。

| 原始记录 | 情境 | 回放结果 |
| --- | --- | --- |
| [F07/U02_R03_accel.csv](https://github.com/joaojtmarques/WEDA-FALL/blob/39e3eff7c8dbd9d114ae59bbd0d9656932cd3576/dataset/50Hz/F07/U02_R03_accel.csv) | 坐姿向后跌倒，受控模拟 | 片段第 3.32 秒触发一次确认 |
| [D01/U02_R03_accel.csv](https://github.com/joaojtmarques/WEDA-FALL/blob/39e3eff7c8dbd9d114ae59bbd0d9656932cd3576/dataset/50Hz/D01/U02_R03_accel.csv) | 日常步行 | 本片段未触发 |

原始 CSV 的第一列为秒，后三列为三轴加速度。根据含重力的静止段约为 9.8，展示单位按 m/s² 处理。原始时间间隔并不均匀，因此按下列步骤生成 [本地片段](../src/fixtures/weda.ts)。

1. 按每行的三轴读数计算合加速度 `Math.hypot(x, y, z)`，保留重力分量。
2. 取原记录从 1.50 秒起到 7.50 秒前的 6 秒。在第 `i` 点用原始时间戳对合加速度做线性插值，目标时间为 `(75 + i) / 50` 秒，`i` 从 0 到 299。
3. 用 `Number(value.toFixed(2))` 保存结果。每段有 300 个点，回放频率为 50 Hz。插值会影响峰值和时序精度，无法还原缺失的原始读数。

## 触发机制与验证

[演示规则](../src/replay.ts) 顺序读取回放点。合加速度先低于 5，随后 0.5 秒内超过 25，再于冲击后 1.5 秒内连续 0.4 秒处于 8 至 12 的范围，才提示用户确认。上述数值均以 m/s² 为单位。只出现一次尖峰、缺少后续稳定片段或遇到无效读数时，不能凭该尖峰推断发生跌倒。

这些阈值根据两段示例选取，目的是演示传感器数据如何触发交互。它们没有经过独立人群验证，不能据此估计准确率、漏报率、误报率或伤害严重程度。研究论文中的机器学习模型和指标不适用于此处的简化规则。

在 Node.js 24 下运行 `node --test tests/replay.test.mjs`。回放触发点换算到原记录为 4.82 秒，落在[作者人工标注](https://github.com/joaojtmarques/WEDA-FALL/blob/39e3eff7c8dbd9d114ae59bbd0d9656932cd3576/dataset/fall_timestamps.csv)的 2.3 至 5.3 秒内。人工标注只用于核对，代码并未按文件名或已知时间触发提示。
