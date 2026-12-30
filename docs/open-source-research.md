# 无设备阶段的开源选型

现阶段用公开腕部数据回放疑似跌倒，用合成日记录演示状态变化。若后续选择 Wear OS，可在 Android Studio 里用模拟器验证传感器接口和手表与手机之间的消息往返。下列两个 Android 工程供后续原生开发参考，网页原型没有嵌入它们的代码。

## 四个值得保留的 GitHub 项目

| 项目与许可 | 适合本项目的部分 | 使用边界 |
| --- | --- | --- |
| [WEDA-FALL](https://github.com/joaojtmarques/WEDA-FALL) · [ODC-By 1.0](https://github.com/joaojtmarques/WEDA-FALL/blob/main/LICENSE) | 腕上 Fitbit Sense 采集的加速度、陀螺仪及方向数据，含日常活动与模拟跌倒。先回放单次记录，再比较易引发误报的动作。 | 年轻受试者在垫子上模拟跌倒。老年组只记录日常动作。公开展示数据或衍生成果时需注明来源、许可并引用下文论文。 |
| [ASSIST-IoT 多模态跌倒数据](https://github.com/ASSIST-IoT-SRIPAS/multimodal-fall-detection-dataset) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | 用 `data/full_acceleration` 比较左右手腕与腰部标签。先看[采集记录](https://github.com/ASSIST-IoT-SRIPAS/multimodal-fall-detection-dataset/blob/main/notes.md)，其中列有连接中断等情况。 | 高处坠落由假人模拟，应与真人地面动作分开评估。引用时注明作者、来源、许可与改动。 |
| [Android Health Samples](https://github.com/android/health-samples/tree/main/health-services) · [Apache-2.0](https://github.com/android/health-samples/blob/main/LICENSE) | `MeasureDataCompose` 演示前台短时测量，`PassiveDataCompose` 演示接收后台更新。先检查可用指标，再请求授权。 | [被动更新](https://developer.android.com/health-and-fitness/health-services)可能延迟到达。测得某一时刻的心率并不意味着已经得到全天静息心率。 |
| [Android Wear OS Samples](https://github.com/android/wear-os-samples/tree/main/DataLayer) · [Apache-2.0](https://github.com/android/wear-os-samples/blob/main/LICENSE) | [DataLayer 示例](https://github.com/android/wear-os-samples/blob/main/DataLayer/README.md)展示用 `DataClient` 同步数据、`MessageClient` 回传消息、`CapabilityClient` 查找对端。可把计数器改为一条带编号的状态记录。 | [Data Layer](https://developer.android.com/training/wearables/data/overview) 依赖 Google Play 服务及配对的 Android 手机。买设备前要核对具体版本。设备回执只能证明应用收到消息，无法证明救援人员已响应。 |

## 一条可核对的回放记录

[F07/U02_R03 三轴 CSV](https://raw.githubusercontent.com/joaojtmarques/WEDA-FALL/main/dataset/50Hz/F07/U02_R03_accel.csv) 对应坐姿向后跌倒的模拟动作。[人工标注表](https://github.com/joaojtmarques/WEDA-FALL/blob/main/dataset/fall_timestamps.csv)记录的区间为 2.3 至 5.3 秒。读取第一列实际相对时间，保留三轴值。画图时可计算三轴平方和的平方根。标称采样率为 50 Hz，行与行的时间差并不恒定。

如果用人工标注触发确认框，展示时标为“按标注回放”。若单独测试识别算法，只把三轴数据和时间交给算法，保留标注用于事后对照。训练、验证和测试应按受试者划分，同一试次的不同降采样版本放在同一组。

数据引用为 João Marques 与 Plinio Moreno，[Online Fall Detection Using Wrist Devices](https://doi.org/10.3390/s23031146)，Sensors，2023，23(3)，1146。数据来源为 [WEDA-FALL](https://github.com/joaojtmarques/WEDA-FALL)，按 [Open Data Commons Attribution License 1.0](https://opendatacommons.org/licenses/by/1-0/) 许可使用。

## 从网页过渡到手表

1. 用 [Wear OS 4 或更高版本的模拟器](https://developer.android.com/health-and-fitness/health-services/simulated-data)运行测量示例，验证“有读数”“不支持该指标”“拒绝授权”三种状态。将模拟器记录与真实测量分开保存。
2. 配对手机与手表模拟器，发送一条带事件编号、测量时间和来源的记录。断开再恢复连接，核对缺失、重复和延迟。分别记录设备接收与用户确认。
3. 拿到真机后再验证采样间隔、熄屏运行、断连和耗电。公开样本和模拟器足以验证软件流程，无法证明真实设备的检出率、救援效果或疾病预测能力。
