package logic

import (
	"context"
	"strings"

	"mindray/internal/authx"
	"mindray/internal/model"
	"mindray/internal/svc"
	"mindray/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type HospitalLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewHospitalLogic(ctx context.Context, svcCtx *svc.ServiceContext) *HospitalLogic {
	return &HospitalLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}

func (l *HospitalLogic) List(req *types.ListHospitalsRequest) (*types.ListHospitalsResponse, error) {
	if err := requireAdminCtx(l.ctx); err != nil {
		return nil, err
	}
	page, size := req.Page, req.PageSize
	if page <= 0 {
		page = 1
	}
	if size <= 0 {
		size = 50
	}
	items, total, err := l.svcCtx.HospitalModel.List(l.ctx, model.HospitalFilter{
		Province: req.Province, Level: resolveLevel(req.Level), Type: resolveType(req.Type),
		Status: req.Status, DeviceCategory: req.DeviceCategory, DeviceModel: resolveModel(req.DeviceModel),
		Keyword: req.Keyword, Sort: req.Sort, Limit: size, Offset: (page - 1) * size,
	})
	if err != nil {
		l.Errorf("list hospitals: %v", err)
		return nil, ErrInternal
	}
	out := make([]types.HospitalInfo, 0, len(items))
	for i := range items {
		out = append(out, toHospitalInfo(&items[i]))
	}
	out = l.attachAttributes(items, out)
	out = l.attachAssayNames(items, out)
	return &types.ListHospitalsResponse{Total: total, Items: out}, nil
}

func (l *HospitalLogic) Search(req *types.SearchHospitalsRequest) (*types.SearchHospitalsResponse, error) {
	// Any logged-in caller may search hospitals for survey fill typeahead.
	limit := req.Limit
	if limit <= 0 {
		limit = 30
	}
	if limit > 50 {
		limit = 50
	}
	items, err := l.svcCtx.HospitalModel.Search(l.ctx, strings.TrimSpace(req.Keyword), limit)
	if err != nil {
		l.Errorf("search hospitals: %v", err)
		return nil, ErrInternal
	}
	out := make([]types.HospitalSearchOption, 0, len(items))
	for i := range items {
		h := &items[i]
		out = append(out, types.HospitalSearchOption{
			Id: h.Id, Name: h.Name, Province: h.Province, City: h.City,
			District: h.District, Level: h.Level, Type: h.Type,
		})
	}
	return &types.SearchHospitalsResponse{Items: out}, nil
}

func (l *HospitalLogic) DashboardList(req *types.DashboardHospitalsRequest) (*types.ListHospitalsResponse, error) {
	if err := requireAdminCtx(l.ctx); err != nil {
		return nil, err
	}
	province := strings.TrimSpace(req.Province)
	if province == "" {
		province = defaultDashboardProvince
	}
	f := model.HospitalFilter{
		Province: province,
		Level: resolveLevel(req.Level), Type: resolveType(req.Type),
		Status: req.Status, DeviceCategory: req.DeviceCategory, DeviceModel: resolveModel(req.DeviceModel),
		Keyword: req.Keyword, AssayCategoryCode: strings.TrimSpace(req.AssayCategory),
		Sort: "updated", Limit: 5000, Offset: 0,
	}
	if city := strings.TrimSpace(req.City); city != "" {
		f.Cities = cityVariants(city)
	} else {
		f.Cities = citiesByAnhuiRegion(req.Region)
	}
	items, total, err := l.svcCtx.HospitalModel.List(l.ctx, f)
	if err != nil {
		l.Errorf("dashboard hospitals: %v", err)
		return nil, ErrInternal
	}
	out := make([]types.HospitalInfo, 0, len(items))
	for i := range items {
		out = append(out, toHospitalInfo(&items[i]))
	}
	out = l.attachAttributes(items, out)
	out = l.attachAssayNames(items, out)
	return &types.ListHospitalsResponse{Total: total, Items: out}, nil
}

func (l *HospitalLogic) Provinces(req *types.DashboardProvincesRequest) (*types.DashboardProvincesResponse, error) {
	if err := requireAdminCtx(l.ctx); err != nil {
		return nil, err
	}
	// 看板已收敛为安徽省：返回地市医院数量，供安徽地图着色（可按套餐/检测类别筛选）
	stats, err := l.svcCtx.HospitalModel.CityStats(l.ctx, defaultDashboardProvince, citiesByAnhuiRegion(req.Region), strings.TrimSpace(req.AssayCategory))
	if err != nil {
		l.Errorf("city stats: %v", err)
		return nil, ErrInternal
	}
	items := make([]types.ProvinceStat, 0, len(stats))
	for _, s := range stats {
		items = append(items, types.ProvinceStat{Name: normalizeAnhuiCity(s.Name), Value: s.Value})
	}
	return &types.DashboardProvincesResponse{Items: items}, nil
}

func (l *HospitalLogic) Get(id int64) (*types.HospitalResponse, error) {
	if err := requireAdminCtx(l.ctx); err != nil {
		return nil, err
	}
	h, err := l.svcCtx.HospitalModel.FindById(l.ctx, id)
	if err != nil {
		return nil, ErrInternal
	}
	if h == nil {
		return nil, NewCodeError(404, "医院不存在")
	}
	info := toHospitalInfo(h)
	if attrs, err := l.svcCtx.MasterDataModel.ListAttributes(l.ctx, id); err == nil {
		info.Attributes = attrs
	}
	if metrics, err := l.svcCtx.MasterDataModel.ListMetrics(l.ctx, id, model.CurrentMetricYear()); err == nil {
		info.Metrics = metrics
	}
	if names, err := l.svcCtx.MasterDataModel.ListAssayNamesByHospitalIDs(l.ctx, []int64{id}); err == nil {
		if n := names[id]; n != nil {
			info.AssayNames = n
		} else {
			info.AssayNames = []string{}
		}
	}
	if codes, err := l.svcCtx.MasterDataModel.ListAssayCategoryCodesByHospitalIDs(l.ctx, []int64{id}); err == nil {
		if c := codes[id]; c != nil {
			info.AssayCategoryCodes = c
		} else {
			info.AssayCategoryCodes = []string{}
		}
	}
	return &types.HospitalResponse{Hospital: info}, nil
}

func (l *HospitalLogic) Create(req *types.HospitalUpsertRequest) (*types.HospitalResponse, error) {
	if err := requireAdminCtx(l.ctx); err != nil {
		return nil, err
	}
	uid, err := authx.UserIDFromCtx(l.ctx)
	if err != nil {
		return nil, ErrUnauthorized
	}
	if err := l.validateUpsert(req); err != nil {
		return nil, err
	}
	matches, err := l.svcCtx.HospitalModel.ListByExactName(l.ctx, req.Name)
	if err != nil {
		return nil, ErrInternal
	}
	if err := checkNewHospitalLocation(matches, req.Province, req.City); err != nil {
		return nil, err
	}
	status := normalizeStatus(req.Status, "pending")
	province := strings.TrimSpace(req.Province)
	region := resolveRegionFromProvince(province, req.Region)
	h := &model.Hospital{
		Name: strings.TrimSpace(req.Name), Province: province,
		City: strings.TrimSpace(req.City), District: strings.TrimSpace(req.District),
		Level: req.Level, Type: req.Type, Status: status,
		Address: strings.TrimSpace(req.Address), Remark: strings.TrimSpace(req.Remark),
		CustomerCode: strings.TrimSpace(req.CustomerCode), Region: region,
		BranchOffice: strings.TrimSpace(req.BranchOffice),
		CreatedBy: ptrInt64(uid), UpdatedBy: ptrInt64(uid),
	}
	markIncompleteHospital(h)
	id, err := l.svcCtx.HospitalModel.Insert(l.ctx, h)
	if err != nil {
		l.Errorf("create hospital: %v", err)
		return nil, NewCodeError(400, "创建医院失败，可能已存在同名医院")
	}
	h.Id = id
	if err := l.upsertHospitalAttributes(id, req.Attributes); err != nil {
		return nil, err
	}
	return l.Get(id)
}

func (l *HospitalLogic) Update(id int64, req *types.HospitalUpsertRequest) (*types.HospitalResponse, error) {
	if err := requireAdminCtx(l.ctx); err != nil {
		return nil, err
	}
	uid, err := authx.UserIDFromCtx(l.ctx)
	if err != nil {
		return nil, ErrUnauthorized
	}
	if err := l.validateUpsert(req); err != nil {
		return nil, err
	}
	existing, err := l.svcCtx.HospitalModel.FindById(l.ctx, id)
	if err != nil {
		return nil, ErrInternal
	}
	if existing == nil {
		return nil, NewCodeError(404, "医院不存在")
	}
	// An abbreviated request must not discard previously required profile details.
	req.Province = firstNonEmpty(req.Province, existing.Province)
	req.City = firstNonEmpty(req.City, existing.City)
	req.Level = firstNonEmpty(req.Level, existing.Level)
	req.Type = firstNonEmpty(req.Type, existing.Type)
	status := normalizeStatus(req.Status, existing.Status)
	province := strings.TrimSpace(req.Province)
	region := resolveRegionFromProvince(province, req.Region)
	h := &model.Hospital{
		Id: id, Name: strings.TrimSpace(req.Name), Province: province,
		City: strings.TrimSpace(req.City), District: strings.TrimSpace(req.District),
		Level: req.Level, Type: req.Type, Status: status,
		Address: strings.TrimSpace(req.Address), Remark: strings.TrimSpace(req.Remark),
		CustomerCode: strings.TrimSpace(req.CustomerCode), Region: region,
		BranchOffice: strings.TrimSpace(req.BranchOffice),
		Archive: existing.Archive, UpdatedBy: ptrInt64(uid),
	}
	markIncompleteHospital(h)
	if h.CustomerCode == "" {
		h.CustomerCode = existing.CustomerCode
	}
	if h.Region == "" {
		h.Region = existing.Region
	}
	if h.BranchOffice == "" {
		h.BranchOffice = existing.BranchOffice
	}
	if err := l.svcCtx.HospitalModel.Update(l.ctx, h); err != nil {
		l.Errorf("update hospital: %v", err)
		return nil, ErrInternal
	}
	if err := l.upsertHospitalAttributes(id, req.Attributes); err != nil {
		return nil, err
	}
	return l.Get(id)
}

func (l *HospitalLogic) Delete(id int64) error {
	if err := requireAdminCtx(l.ctx); err != nil {
		return err
	}
	existing, err := l.svcCtx.HospitalModel.FindById(l.ctx, id)
	if err != nil {
		return ErrInternal
	}
	if existing == nil {
		return NewCodeError(404, "医院不存在")
	}
	if err := l.svcCtx.HospitalModel.Delete(l.ctx, id); err != nil {
		l.Errorf("delete hospital: %v", err)
		return NewCodeError(400, "删除失败，可能仍有关联案例")
	}
	return nil
}




func (l *HospitalLogic) upsertHospitalAttributes(hospitalID int64, attrs map[string]string) error {
	if len(attrs) == 0 {
		return nil
	}
	normalized := map[string]string{}
	for k, v := range attrs {
		key := strings.TrimSpace(k)
		if mapped, ok := model.KnownAttributeKeys[key]; ok {
			key = mapped
		}
		val := strings.TrimSpace(v)
		if key == "" {
			continue
		}
		if key == "customer_stage" && !model.IsAllowedEnum(val, model.CustomerStageEnum) {
			return NewCodeError(400, "客户所在阶段不在可选范围内")
		}
		normalized[key] = val
	}
	if err := l.svcCtx.MasterDataModel.UpsertAttributes(l.ctx, hospitalID, normalized); err != nil {
		l.Errorf("upsert hospital attributes: %v", err)
		return ErrInternal
	}
	return nil
}

func (l *HospitalLogic) attachAssayNames(items []model.Hospital, out []types.HospitalInfo) []types.HospitalInfo {
	ids := make([]int64, 0, len(items))
	for i := range items {
		ids = append(ids, items[i].Id)
	}
	namesByID, err := l.svcCtx.MasterDataModel.ListAssayNamesByHospitalIDs(l.ctx, ids)
	if err != nil {
		l.Errorf("list assay names batch: %v", err)
	} else {
		for i := range out {
			if names, ok := namesByID[out[i].Id]; ok {
				out[i].AssayNames = names
			} else {
				out[i].AssayNames = []string{}
			}
		}
	}
	codesByID, err := l.svcCtx.MasterDataModel.ListAssayCategoryCodesByHospitalIDs(l.ctx, ids)
	if err != nil {
		l.Errorf("list assay category codes batch: %v", err)
		return out
	}
	for i := range out {
		if codes, ok := codesByID[out[i].Id]; ok {
			out[i].AssayCategoryCodes = codes
		} else {
			out[i].AssayCategoryCodes = []string{}
		}
	}
	return out
}

func (l *HospitalLogic) attachAttributes(items []model.Hospital, out []types.HospitalInfo) []types.HospitalInfo {
	ids := make([]int64, 0, len(items))
	for i := range items {
		ids = append(ids, items[i].Id)
	}
	attrsByID, err := l.svcCtx.MasterDataModel.ListAttributesByHospitalIDs(l.ctx, ids)
	if err != nil {
		l.Errorf("list attributes batch: %v", err)
		return out
	}
	for i := range out {
		if attrs, ok := attrsByID[out[i].Id]; ok {
			out[i].Attributes = attrs
		}
	}
	return out
}

func (l *HospitalLogic) validateUpsert(req *types.HospitalUpsertRequest) error {
	req.Name = strings.TrimSpace(req.Name)
	req.Province = strings.TrimSpace(req.Province)
	req.City = strings.TrimSpace(req.City)
	req.Level = strings.TrimSpace(req.Level)
	req.Type = strings.TrimSpace(req.Type)
	if req.Name == "" {
		return NewCodeError(400, "请输入客户名称")
	}
	if req.Level != "" && !isAllowedHospitalLevel(req.Level) {
		return NewCodeError(400, "请选择有效的医院级别")
	}
	if req.Type != "" && !isAllowedHospitalType(req.Type) {
		return NewCodeError(400, "请选择有效的客户类型")
	}
	return nil
}

func checkNewHospitalLocation(matches []model.Hospital, province, city string) error {
	for _, h := range matches {
		if h.Province == "" || h.City == "" || province == "" || city == "" || (h.Province == province && h.City == city) {
			return NewCodeError(409, "已有同名客户，请核对已有档案和所在省市")
		}
	}
	return nil
}

func markIncompleteHospital(h *model.Hospital) {
	if h.Status != "inactive" && (h.Province == "" || h.City == "" || h.Level == "" || h.Type == "") {
		h.Status = "pending"
	}
}
