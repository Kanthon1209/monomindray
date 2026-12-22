package main

import "testing"

func TestRegisteredRoutes(t *testing.T) {
	g := load()
	if len(g.seen) != 91 {
		t.Fatalf("got %d operations, review coverage when routes change", len(g.seen))
	}
	route := func(path, method string) obj {
		t.Helper()
		op, ok := g.paths["/api/v1/"+path][method].(obj)
		if !ok {
			t.Fatalf("missing %s %s", method, path)
		}
		return op
	}
	if route("auth/login", "post")["security"] != nil {
		t.Fatal("login must be public")
	}
	if op := route("surveys/review-events", "get"); op["security"] == nil || op["x-admin-only"] != true {
		t.Fatal("review events require an administrator")
	}
	if op := route("me/survey-submissions/{id}", "delete"); op["security"] == nil || op["x-admin-only"] != nil || op["responses"].(obj)["204"] == nil {
		t.Fatal("deleting a personal submission requires login and returns no content")
	}
	if op := route("user/profile", "get"); op["security"] == nil || op["x-admin-only"] != nil {
		t.Fatal("profile requires login")
	}
	for _, method := range []string{"get", "put"} {
		if op := route("user/display-preferences", method); op["x-admin-only"] != true || op["security"] == nil {
			t.Fatal("display preferences require an administrator")
		}
	}
	for _, endpoint := range [][2]string{{"surveys/preview", "post"}, {"surveys/preview", "delete"}, {"surveys/preview/{collectorId}/tasks", "get"}, {"surveys/preview/{collectorId}/tasks/{id}", "get"}} {
		if op := route(endpoint[0], endpoint[1]); op["x-admin-only"] != true || op["security"] == nil {
			t.Fatal("survey preview requires an administrator")
		}
	}
	if op := route("surveys/campaigns/{id}", "put"); op["x-admin-only"] != true || op["security"] == nil {
		t.Fatal("editing campaigns requires an administrator")
	}
	if op := route("surveys/campaigns/{id}/assignments", "post"); op["x-admin-only"] != true || op["security"] == nil {
		t.Fatal("adding campaign assignments requires an administrator")
	}
	if op := route("admin/users/{id}", "put"); op["x-admin-only"] != true || op["security"] == nil {
		t.Fatal("admin guard missing")
	}
	for _, endpoint := range [][2]string{{"catalog/impact", "get"}, {"catalog/history", "get"}, {"catalog/change", "post"}} {
		if op := route(endpoint[0], endpoint[1]); op["security"] == nil || op["x-admin-only"] != true {
			t.Fatal("catalog management requires an administrator")
		}
	}
	for _, path := range []string{"assay-projects/{id}", "eqa/fields/{code}"} {
		op := route(path, "delete")
		if op["x-admin-only"] != true || op["requestBody"].(obj)["required"] != true {
			t.Fatal("deletion requires admin confirmation")
		}
	}
	if route("assay-projects/{id}", "delete")["responses"].(obj)["204"] == nil {
		t.Fatal("expected 204")
	}
	if route("surveys/submissions/{id}/approve", "post")["requestBody"].(obj)["required"] != false {
		t.Fatal("optional review body")
	}
	if params := route("surveys/templates/{id}", "delete")["parameters"].([]obj); len(params) != 2 || params[1]["name"] != "force" {
		t.Fatal(params)
	}
	if params := route("me/survey-assignments/{id}/hospital-prefill", "get")["parameters"].([]obj); len(params) != 5 || params[0]["in"] != "path" {
		t.Fatal(params)
	}
	if params := route("auth/password-reset/validate", "get")["parameters"].([]obj); params[0]["required"] != true {
		t.Fatal(params)
	}
	props := func(name string) obj { return g.schemas[name].(obj)["properties"].(obj) }
	if props("AdminUpdateUserRequest")["id"] != nil {
		t.Fatal("path id leaked into JSON body")
	}
	if props("CustomerUpsertRequest")["hospitalId"].(obj)["anyOf"] == nil {
		t.Fatal("missing nullable input")
	}
	if props("AssayTreeNode")["children"].(obj)["items"].(obj)["$ref"] != "#/components/schemas/AssayTreeNode" {
		t.Fatal("tree recursion")
	}
}
