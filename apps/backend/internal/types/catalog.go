package types

type CatalogImpactRequest struct {
	Domain string `form:"domain"`
	Code   string `form:"code"`
}
type CatalogImpactResponse struct {
	Name           string `json:"name"`
	Status         string `json:"status"`
	Legacy         bool   `json:"legacy"`
	CanDelete      bool   `json:"canDelete"`
	Children       int64  `json:"children"`
	Hospitals      int64  `json:"hospitals"`
	Devices        int64  `json:"devices"`
	Participations int64  `json:"participations"`
	Submissions    int64  `json:"submissions"`
	Snapshots      int64  `json:"snapshots"`
	Templates      int64  `json:"templates"`
	Campaigns      int64  `json:"campaigns"`
	Archives       int64  `json:"archives"`
	Changes        int64  `json:"changes"`
}

type CatalogChangeRequest struct {
	Domain       string `json:"domain"`
	Code         string `json:"code"`
	Action       string `json:"action"`
	Confirmation string `json:"confirmation,optional"`
}
type CatalogDeleteRequest struct {
	Confirmation string `json:"confirmation"`
}
type CatalogHistoryRequest struct {
	Domain string `form:"domain"`
	Before int64  `form:"before,optional"`
}
type CatalogEventInfo struct {
	ID      int64  `json:"id"`
	Code    string `json:"code"`
	Action  string `json:"action"`
	Actor   string `json:"actor"`
	OldName string `json:"oldName"`
	NewName string `json:"newName"`
	OldSort int    `json:"oldSort"`
	NewSort int    `json:"newSort"`
	At      string `json:"at"`
}
type CatalogHistoryResponse struct {
	Items []CatalogEventInfo `json:"items"`
	Next  int64              `json:"next"`
}
