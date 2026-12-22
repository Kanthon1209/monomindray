# 业务代码索引

先定位要改的业务动作，再读对应文件。页面地址从 apps/frontend/app 查，业务实现从 [features](../../apps/frontend/features) 查。下表前端路径相对 features，后端路径相对 [internal](../../apps/backend/internal)，省略扩展名。

| 要改什么 | 前端入口 | 后端入口 |
|---|---|---|
| 系统设置、管理员看板与提交日志显示 | settings/SettingsPage、AdminDisplaySettings、../lib/display-prefs | handler/userhandler、handler/display_preferences、logic/display_preferences、model/display_preferences |
| 登录与认证 | ../lib/auth | handler/loginhandler、logic/loginlogic |
| 用户管理 | users/UsersPage、PasswordResetsPage、AccountList、../lib/users-admin | handler/adminuserhandler、logic/adminuserlogic |
| 密码重置 | ../lib/password-reset | handler/passwordresethandler、logic/passwordresetlogic |
| 地图看板、分析报告 | dashboard/analysisReport、ChartContextMenu、HospitalFilters、../app/components/FilterBar、ChinaMap、HospitalPanel、HospitalDetailSheet、hospitals/api | handler/hospitals、logic/hospitallogic |
| 模板列表、增删改 | surveys/templates/TemplateList、templateActions | logic/survey_templates |
| 字段映射、模板校验 | surveys/templates/fieldMapping、schemaRules、fieldActions | logic/survey_validation |
| 模板分组、拖拽排序 | surveys/templates/TemplateEditor、sectionActions | logic/survey_templates |
| 设备与 EQA 题块 | surveys/templates/BlockDialog、blockActions、specialBlocks | logic/survey_device_validation |
| 问卷发放、自由采集、结束采集 | surveys/distribution、surveys/campaigns/useCampaigns、CampaignForm、CampaignTable、CampaignClients | logic/survey_campaigns、model/survey_campaigns |
| 专项采集参与人、任务改名、客户追加、转交、移除与删除答卷 | surveys/campaigns/useAllocation、CampaignAllocation、DeleteAnswersDialog、ClientSearch、NewClientDialog | logic/survey_allocation、logic/survey_campaign_edit、model/survey_allocation、model/survey_campaign_edit、model/survey_campaign_answer_delete、model/hospital_search |
| 答卷提交与审核日志、热力图 | surveys/progress/SubmissionLog、ReviewDay、SubmissionHeatmap、SubmissionOverview、submission-activity | handler/survey_progress、logic/survey_progress、model/survey_progress、model/survey_review_events、model/survey_review、../migrations/051_survey_review_events |
| 采集进度与导出 | surveys/progress/campaign-progress-panel、CollectorProgressDialog、progress、progress-report、survey-progress-export、survey-progress-layout | logic/survey_progress、model/survey_progress |
| 采集员问卷只读查看 | surveys/preview/SurveyPreviewPage、CollectorTasks | handler/survey_preview、logic/survey_preview、authx/survey_preview |
| 任务、草稿、提交与删除 | surveys/assignments/SurveyTasksPage、SurveyTaskFillPage、api | logic/survey_assignments、model/survey_submissions、survey_delete |
| 答题表单与校验 | surveys/answers/SurveyAnswersForm、scalarRenderer、validation | logic/survey_validation |
| 医院预填 | surveys/answers/useSurveyAnswers、mergePrefill | logic/survey_hospital_prefill、survey_prefill_mapping |
| 答卷审核与驳回 | surveys/review/useReview、ReviewEditor、surveys/answers/SurveyAnswersView、DeviceAnswers | logic/survey_review、model/survey_review |
| 审批差异 | surveys/review/ApproveOverwriteDialog | logic/survey_approve_preview、survey_preview_* |
| 写回医院与设备 | surveys/review/api | logic/survey_publish_plan、survey_publish_hospital、survey_publish_devices |
| 撤销审批 | surveys/review/useReview | logic/survey_unapprove、survey_snapshot、survey_restore |
| 客户管理页 | customers/CustomersPage、useCustomers、CustomerDialog、AddDeviceDialog | logic/hospitallogic、devicelogic |
| 客户阶段、屏蔽未提交和测试 | customers/customer-stage-panel、StageSettings | 前端筛选 |
| 医院、联系人 | hospitals/api、customers/api | handler/hospitals、customers |
| 设备管理 | devices/DevicesPage、CreateDeviceDialog、DeviceAssays、DeviceList、DeviceStatusBadge、api | logic/devicelogic |
| 设备必填项与展示 | devices/deviceBlock、DeviceBlockField | logic/devicelogic、survey_device_validation |
| 目录引用、停用、恢复、删除与日志 | catalog/CatalogManagement、assays/AssayProjectsPage、eqa/SubjectTreeAdmin | handler/catalog、logic/catalog、model/catalog、052_catalog_protection |
| 检测项目 | assays/AssayProjectsPage、api、AssayTreeField | logic/assayprojectlogic |
| EQA 字典、参评、看板 | eqa/api、EqaDashboardPage、ProjectOverview、SubjectTreeAdmin、ParticipationField | logic/eqa_fields、eqa_participations、eqa_dashboard |
| EQA 问卷回写 | eqa/ParticipationField | logic/eqa_writeback、eqa_hospital |

## 跨模块修改

- 前端直接从对应业务文件导入。客户管理页操作医院档案时使用 hospitals/api，联系人接口归 customers/api。通用 HTTP 逻辑保留在 lib/api.ts、lib/authorized-api.ts。
- 问卷模板状态由 useTemplateState 管理，useTemplateManager 组合各组操作。修改某个弹窗时从对应组件及操作文件开始。
- 后端沿用 handler、logic、model、types 四个包。按业务前缀找文件，包内调用无需额外转发。Go 的结构定义分布在 internal/types 下。
- 只有请求或响应变化时才需要更新[接口契约](../../contracts/README.md)。定位单个接口时先搜索操作名，通常无需通读生成文件。
