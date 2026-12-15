package logic

import (
	"encoding/json"
	"strconv"
	"strings"
	"time"

	"mindray/internal/model"
)

type hospitalPublishOutcome struct {
	HospitalID int64
	Created    bool
	Before     *approvalHospitalState
}

type approvalHospitalState struct {
	Hospital   *approvalHospitalSnap  `json:"hospital,omitempty"`
	Devices    []approvalDeviceSnap   `json:"devices,omitempty"`
	Attributes map[string]string      `json:"attributes,omitempty"`
	Metrics    []model.HospitalMetric `json:"metrics,omitempty"`
	AssayCodes []string               `json:"assayCodes,omitempty"`
	Eqa        []approvalEqaSnap      `json:"eqa,omitempty"`
}

type approvalSnapshot struct {
	Version             int                    `json:"version"`
	PreviousHospitalId  *int64                 `json:"previousHospitalId,omitempty"`
	PublishedHospitalId int64                  `json:"publishedHospitalId"`
	HospitalCreated     bool                   `json:"hospitalCreated"`
	Hospital            *approvalHospitalSnap  `json:"hospital,omitempty"`
	Devices             []approvalDeviceSnap   `json:"devices,omitempty"`
	Attributes          map[string]string      `json:"attributes,omitempty"`
	Metrics             []model.HospitalMetric `json:"metrics,omitempty"`
	AssayCodes          []string               `json:"assayCodes,omitempty"`
	Eqa                 []approvalEqaSnap      `json:"eqa,omitempty"`
}

type approvalHospitalSnap struct {
	Name         string         `json:"name"`
	Province     string         `json:"province"`
	City         string         `json:"city"`
	District     string         `json:"district"`
	Level        string         `json:"level"`
	Type         string         `json:"type"`
	Status       string         `json:"status"`
	Address      string         `json:"address"`
	Remark       string         `json:"remark"`
	CustomerCode string         `json:"customerCode"`
	Region       string         `json:"region"`
	BranchOffice string         `json:"branchOffice"`
	Archive      map[string]any `json:"archive,omitempty"`
}

type approvalDeviceSnap struct {
	Id                  int64    `json:"id"`
	Brand               string   `json:"brand"`
	Category            string   `json:"category"`
	AssayLineCode       string   `json:"assayLineCode"`
	Model               string   `json:"model"`
	SerialNo            string   `json:"serialNo"`
	Status              string   `json:"status"`
	InstalledAt         string   `json:"installedAt,omitempty"`
	EnabledAt           string   `json:"enabledAt,omitempty"`
	UsageLocation       string   `json:"usageLocation"`
	Remark              string   `json:"remark"`
	ServiceEvaluation   string   `json:"serviceEvaluation"`
	ReagentBrand        string   `json:"reagentBrand"`
	MonthlySampleVolume string   `json:"monthlySampleVolume"`
	DeptHead            string   `json:"deptHead"`
	ChannelCsa          string   `json:"channelCsa"`
	ItemCodes           []string `json:"itemCodes,omitempty"`
}

type approvalEqaSnap struct {
	Id          int64                 `json:"id"`
	Year        int                   `json:"year"`
	Scope       string                `json:"scope"`
	Tags        []string              `json:"tags,omitempty"`
	OwnerUserId *int64                `json:"ownerUserId,omitempty"`
	Items       []approvalEqaItemSnap `json:"items,omitempty"`
}

type approvalEqaItemSnap struct {
	FieldCode string `json:"fieldCode"`
	Value     bool   `json:"value"`
}

const (
	publishRollbackRestored        = "restored"
	publishRollbackHospitalDeleted = "hospital_deleted"
	publishRollbackUnavailable     = "unavailable"
	publishRollbackSkippedInUse    = "skipped_in_use"
)

func (l *SurveyLogic) saveApprovalSnapshot(id int64, previousHospitalID *int64, outcome hospitalPublishOutcome) error {
	snap := approvalSnapshot{
		Version:             1,
		PreviousHospitalId:  previousHospitalID,
		PublishedHospitalId: outcome.HospitalID,
		HospitalCreated:     outcome.Created,
	}
	if outcome.Before != nil {
		snap.Hospital = outcome.Before.Hospital
		snap.Devices = outcome.Before.Devices
		snap.Attributes = outcome.Before.Attributes
		snap.Metrics = outcome.Before.Metrics
		snap.AssayCodes = outcome.Before.AssayCodes
		snap.Eqa = outcome.Before.Eqa
	}
	raw, err := json.Marshal(snap)
	if err != nil {
		return err
	}
	return l.svcCtx.SurveyModel.SetApprovalSnapshot(l.ctx, id, raw)
}

func (l *SurveyLogic) captureHospitalPublishState(hospitalID int64) (*approvalHospitalState, error) {
	if hospitalID <= 0 {
		return nil, nil
	}
	h, err := l.svcCtx.HospitalModel.FindById(l.ctx, hospitalID)
	if err != nil {
		return nil, err
	}
	if h == nil {
		return nil, nil
	}
	devices, err := l.svcCtx.DeviceModel.ListByHospital(l.ctx, hospitalID)
	if err != nil {
		return nil, err
	}
	attrs, err := l.svcCtx.MasterDataModel.ListAttributes(l.ctx, hospitalID)
	if err != nil {
		return nil, err
	}
	metrics, err := l.svcCtx.MasterDataModel.ListAllMetrics(l.ctx, hospitalID)
	if err != nil {
		return nil, err
	}
	assayCodes, err := l.svcCtx.MasterDataModel.ListHospitalOwnAssayCodes(l.ctx, hospitalID)
	if err != nil {
		return nil, err
	}
	eqa, err := l.captureEqaState(hospitalID)
	if err != nil {
		return nil, err
	}
	state := &approvalHospitalState{
		Hospital:   hospitalToSnap(h),
		Devices:    make([]approvalDeviceSnap, 0, len(devices)),
		Attributes: attrs,
		Metrics:    metrics,
		AssayCodes: assayCodes,
		Eqa:        eqa,
	}
	if state.Attributes == nil {
		state.Attributes = map[string]string{}
	}
	if state.Metrics == nil {
		state.Metrics = []model.HospitalMetric{}
	}
	if state.AssayCodes == nil {
		state.AssayCodes = []string{}
	}
	for i := range devices {
		state.Devices = append(state.Devices, deviceToSnap(&devices[i]))
	}
	return state, nil
}

func (l *SurveyLogic) captureEqaState(hospitalID int64) ([]approvalEqaSnap, error) {
	out := []approvalEqaSnap{}
	if hospitalID <= 0 {
		return out, nil
	}
	offset := 0
	var total int64 = -1
	for {
		page, n, err := l.svcCtx.EqaModel.ListParticipations(l.ctx, 0, "", hospitalID, 0, "", 200, offset)
		if err != nil {
			return nil, err
		}
		if total < 0 {
			total = n
		}
		for i := range page {
			p := page[i]
			items, err := l.svcCtx.EqaModel.ListItems(l.ctx, p.Id)
			if err != nil {
				return nil, err
			}
			snap := approvalEqaSnap{
				Id:          p.Id,
				Year:        p.Year,
				Scope:       p.Scope,
				Tags:        p.Tags,
				OwnerUserId: p.OwnerUserId,
				Items:       make([]approvalEqaItemSnap, 0, len(items)),
			}
			for _, it := range items {
				snap.Items = append(snap.Items, approvalEqaItemSnap{FieldCode: it.FieldCode, Value: it.Value})
			}
			out = append(out, snap)
		}
		offset += len(page)
		if len(page) == 0 || int64(offset) >= total {
			break
		}
	}
	return out, nil
}

func hospitalToSnap(h *model.Hospital) *approvalHospitalSnap {
	if h == nil {
		return nil
	}
	archive := h.Archive
	if archive == nil {
		archive = map[string]any{}
	}
	return &approvalHospitalSnap{
		Name:         h.Name,
		Province:     h.Province,
		City:         h.City,
		District:     h.District,
		Level:        h.Level,
		Type:         h.Type,
		Status:       h.Status,
		Address:      h.Address,
		Remark:       h.Remark,
		CustomerCode: h.CustomerCode,
		Region:       h.Region,
		BranchOffice: h.BranchOffice,
		Archive:      archive,
	}
}

func deviceToSnap(d *model.Device) approvalDeviceSnap {
	codes := d.ItemCodes
	if codes == nil {
		codes = []string{}
	}
	return approvalDeviceSnap{
		Id:                  d.Id,
		Brand:               d.Brand,
		Category:            d.Category,
		AssayLineCode:       d.AssayLineCode,
		Model:               d.Model,
		SerialNo:            d.SerialNo,
		Status:              d.Status,
		InstalledAt:         formatSnapDate(d.InstalledAt),
		EnabledAt:           formatSnapDate(d.EnabledAt),
		UsageLocation:       d.UsageLocation,
		Remark:              d.Remark,
		ServiceEvaluation:   d.ServiceEvaluation,
		ReagentBrand:        d.ReagentBrand,
		MonthlySampleVolume: d.MonthlySampleVolume,
		DeptHead:            d.DeptHead,
		ChannelCsa:          d.ChannelCsa,
		ItemCodes:           codes,
	}
}

func formatSnapDate(t *time.Time) string {
	if t == nil {
		return ""
	}
	return t.Format(time.RFC3339)
}

func parseSnapDate(raw string) *time.Time {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil
	}
	layouts := []string{time.RFC3339, "2006-01-02", "2006-01-02T15:04:05", "2006/01/02"}
	for _, layout := range layouts {
		if t, err := time.Parse(layout, raw); err == nil {
			return &t
		}
	}
	return nil
}

func eqaKey(year int, scope string) string {
	return strings.TrimSpace(scope) + ":" + strconv.Itoa(year)
}
