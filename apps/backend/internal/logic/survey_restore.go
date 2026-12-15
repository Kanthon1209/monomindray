package logic

import (
	"strings"

	"mindray/internal/model"
)

func (l *SurveyLogic) restoreHospitalPublishState(hospitalID int64, snap *approvalSnapshot) error {
	if hospitalID <= 0 {
		return NewCodeError(409, "无法回滚：原客户资料已不存在")
	}
	h, err := l.svcCtx.HospitalModel.FindById(l.ctx, hospitalID)
	if err != nil {
		l.Errorf("restore find hospital: %v", err)
		return ErrInternal
	}
	if h == nil {
		return NewCodeError(409, "无法回滚：原客户资料已不存在")
	}
	if snap.Hospital != nil {
		hs := snap.Hospital
		h.Name = hs.Name
		h.Province = hs.Province
		h.City = hs.City
		h.District = hs.District
		h.Level = hs.Level
		h.Type = hs.Type
		if hs.Status != "" {
			h.Status = hs.Status
		}
		h.Address = hs.Address
		h.Remark = hs.Remark
		h.CustomerCode = hs.CustomerCode
		h.Region = hs.Region
		h.BranchOffice = hs.BranchOffice
		if hs.Archive != nil {
			h.Archive = hs.Archive
		} else {
			h.Archive = map[string]any{}
		}
		if err := l.svcCtx.HospitalModel.Update(l.ctx, h); err != nil {
			l.Errorf("restore hospital update: %v", err)
			return ErrInternal
		}
	}
	if err := l.restoreDevices(hospitalID, snap.Devices); err != nil {
		return err
	}
	attrs := snap.Attributes
	if attrs == nil {
		attrs = map[string]string{}
	}
	if err := l.svcCtx.MasterDataModel.ReplaceAttributes(l.ctx, hospitalID, attrs); err != nil {
		l.Errorf("restore attributes: %v", err)
		return ErrInternal
	}
	metrics := snap.Metrics
	if metrics == nil {
		metrics = []model.HospitalMetric{}
	}
	if err := l.svcCtx.MasterDataModel.ReplaceAllMetrics(l.ctx, hospitalID, metrics); err != nil {
		l.Errorf("restore metrics: %v", err)
		return ErrInternal
	}
	if err := l.svcCtx.DeviceModel.SyncHospitalAssaysFromDevices(l.ctx, hospitalID); err != nil {
		l.Errorf("restore sync assays from devices: %v", err)
		return ErrInternal
	}
	codes := snap.AssayCodes
	if codes == nil {
		codes = []string{}
	}
	if err := l.svcCtx.MasterDataModel.ReplaceHospitalAssaysByCodes(l.ctx, hospitalID, codes, "own"); err != nil {
		l.Errorf("restore own assays: %v", err)
		return ErrInternal
	}
	if err := l.restoreEqaState(hospitalID, snap.Eqa); err != nil {
		return err
	}
	return nil
}

func (l *SurveyLogic) restoreDevices(hospitalID int64, snaps []approvalDeviceSnap) error {
	current, err := l.svcCtx.DeviceModel.ListByHospital(l.ctx, hospitalID)
	if err != nil {
		l.Errorf("restore list devices: %v", err)
		return ErrInternal
	}
	byID := map[int64]*model.Device{}
	bySerial := map[string]*model.Device{}
	for i := range current {
		d := &current[i]
		byID[d.Id] = d
		if s := strings.TrimSpace(d.SerialNo); s != "" {
			bySerial[s] = d
		}
	}
	keep := map[int64]struct{}{}
	for i := range snaps {
		s := snaps[i]
		target := byID[s.Id]
		if target == nil {
			if serial := strings.TrimSpace(s.SerialNo); serial != "" {
				target = bySerial[serial]
			}
		}
		dev := &model.Device{
			HospitalId:          hospitalID,
			Brand:               s.Brand,
			Category:            s.Category,
			AssayLineCode:       s.AssayLineCode,
			Model:               s.Model,
			SerialNo:            s.SerialNo,
			Status:              s.Status,
			InstalledAt:         parseSnapDate(s.InstalledAt),
			EnabledAt:           parseSnapDate(s.EnabledAt),
			UsageLocation:       s.UsageLocation,
			Remark:              s.Remark,
			ServiceEvaluation:   s.ServiceEvaluation,
			ReagentBrand:        s.ReagentBrand,
			MonthlySampleVolume: s.MonthlySampleVolume,
			DeptHead:            s.DeptHead,
			ChannelCsa:          s.ChannelCsa,
			ItemCodes:           s.ItemCodes,
		}
		if dev.ItemCodes == nil {
			dev.ItemCodes = []string{}
		}
		if dev.Status == "" {
			dev.Status = "active"
		}
		if target != nil {
			dev.Id = target.Id
			if err := l.svcCtx.DeviceModel.Update(l.ctx, dev); err != nil {
				l.Errorf("restore update device: %v", err)
				return ErrInternal
			}
			keep[dev.Id] = struct{}{}
			continue
		}
		newID, err := l.svcCtx.DeviceModel.Insert(l.ctx, dev)
		if err != nil {
			l.Errorf("restore insert device: %v", err)
			return ErrInternal
		}
		keep[newID] = struct{}{}
	}
	for _, d := range current {
		if _, ok := keep[d.Id]; ok {
			continue
		}
		if err := l.svcCtx.DeviceModel.Delete(l.ctx, d.Id); err != nil {
			l.Errorf("restore delete device: %v", err)
			return ErrInternal
		}
	}
	return nil
}

func (l *SurveyLogic) restoreEqaState(hospitalID int64, snaps []approvalEqaSnap) error {
	current, err := l.captureEqaState(hospitalID)
	if err != nil {
		l.Errorf("restore list eqa: %v", err)
		return ErrInternal
	}
	byID := map[int64]int64{}
	byKey := map[string]int64{}
	for _, p := range current {
		byID[p.Id] = p.Id
		byKey[eqaKey(p.Year, p.Scope)] = p.Id
	}
	keep := map[int64]struct{}{}
	for i := range snaps {
		s := snaps[i]
		pid := byID[s.Id]
		if pid == 0 {
			pid = byKey[eqaKey(s.Year, s.Scope)]
		}
		items := make([]model.EqaParticipationItem, 0, len(s.Items))
		for _, it := range s.Items {
			code := strings.TrimSpace(it.FieldCode)
			if code == "" {
				continue
			}
			items = append(items, model.EqaParticipationItem{FieldCode: code, Value: it.Value})
		}
		if pid > 0 {
			p, err := l.svcCtx.EqaModel.FindParticipation(l.ctx, pid)
			if err != nil || p == nil {
				l.Errorf("restore find eqa: %v", err)
				return ErrInternal
			}
			p.Year = s.Year
			p.Scope = s.Scope
			if s.Tags != nil {
				p.Tags = s.Tags
			} else {
				p.Tags = []string{}
			}
			p.OwnerUserId = s.OwnerUserId
			if _, err := l.svcCtx.EqaModel.UpdateParticipation(l.ctx, p); err != nil {
				l.Errorf("restore update eqa: %v", err)
				return ErrInternal
			}
			if err := l.svcCtx.EqaModel.ReplaceItems(l.ctx, pid, items); err != nil {
				l.Errorf("restore replace eqa items: %v", err)
				return ErrInternal
			}
			keep[pid] = struct{}{}
			continue
		}
		created, err := l.svcCtx.EqaModel.CreateParticipation(l.ctx, &model.EqaParticipation{
			HospitalId:  hospitalID,
			Year:        s.Year,
			Scope:       s.Scope,
			Tags:        s.Tags,
			OwnerUserId: s.OwnerUserId,
		})
		if err != nil || created == nil {
			l.Errorf("restore create eqa: %v", err)
			return ErrInternal
		}
		if err := l.svcCtx.EqaModel.ReplaceItems(l.ctx, created.Id, items); err != nil {
			l.Errorf("restore create eqa items: %v", err)
			return ErrInternal
		}
		keep[created.Id] = struct{}{}
	}
	for _, p := range current {
		if _, ok := keep[p.Id]; ok {
			continue
		}
		if err := l.svcCtx.EqaModel.DeleteParticipation(l.ctx, p.Id); err != nil {
			l.Errorf("restore delete eqa: %v", err)
			return ErrInternal
		}
	}
	return nil
}
