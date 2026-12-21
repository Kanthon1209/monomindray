// Generate OpenAPI from the compiled handler package without starting an API or DB.
package main

import (
	"bytes"
	"encoding/json"
	"flag"
	"fmt"
	"go/ast"
	"go/constant"
	"go/types"
	"os"
	"reflect"
	"slices"
	"strings"

	"golang.org/x/tools/go/packages"
)

type obj = map[string]any
type generator struct {
	info    *types.Info
	funcs   map[string]*ast.FuncDecl
	paths   map[string]obj
	schemas obj
	seen    map[string]bool
}

func main() {
	check := flag.Bool("check", false, "compare with committed OpenAPI")
	flag.Parse()
	g := load()
	doc := obj{"openapi": "3.1.0", "info": obj{"title": "Mindray API", "version": "v1"}, "paths": g.paths,
		"components": obj{"schemas": g.schemas, "securitySchemes": obj{"bearerAuth": obj{"type": "http", "scheme": "bearer", "bearerFormat": "JWT"}}}}
	data, err := json.MarshalIndent(doc, "", "  ")
	if err != nil {
		panic(err)
	}
	data = append(data, '\n')
	const path = "../openapi.json"
	if *check {
		old, err := os.ReadFile(path)
		if err != nil || !bytes.Equal(data, old) {
			fmt.Fprintln(os.Stderr, "OpenAPI drift: run task api:generate")
			os.Exit(1)
		}
	} else if err := os.WriteFile(path, data, 0644); err != nil {
		panic(err)
	}
	fmt.Printf("%d operations, %d paths, %d schemas\n", len(g.seen), len(g.paths), len(g.schemas))
}

func load() generator {
	pkgs, err := packages.Load(&packages.Config{Dir: "../../apps/backend", Mode: packages.LoadSyntax}, "./internal/handler")
	if err != nil {
		panic(err)
	}
	if packages.PrintErrors(pkgs) > 0 || len(pkgs) != 1 {
		panic("cannot load handlers")
	}
	pkg := pkgs[0]
	g := generator{pkg.TypesInfo, map[string]*ast.FuncDecl{}, map[string]obj{}, obj{}, map[string]bool{}}
	for _, file := range pkg.Syntax {
		for _, decl := range file.Decls {
			if f, ok := decl.(*ast.FuncDecl); ok {
				g.funcs[f.Name.Name] = f
			}
		}
	}
	g.schema(pkg.Imports["mindray/internal/types"].Types.Scope().Lookup("ErrorResponse").Type())
	g.routes()
	return g
}

func selector(x ast.Expr) string {
	if s, ok := x.(*ast.SelectorExpr); ok {
		return s.Sel.Name
	}
	return ""
}
func (g *generator) str(x ast.Expr) string { return constant.StringVal(g.info.Types[x].Value) }

func (g *generator) routes() {
	// Resolve both inline []rest.Route and the named adminRoutes slice.
	for _, stmt := range g.funcs["RegisterHandlers"].Body.List {
		expr, ok := stmt.(*ast.ExprStmt)
		if !ok {
			continue
		}
		call := expr.X.(*ast.CallExpr)
		if selector(call.Fun) != "AddRoutes" {
			panic("unsupported registration")
		}
		jwt, admin := false, false
		ast.Inspect(call, func(n ast.Node) bool {
			if s, ok := n.(*ast.SelectorExpr); ok {
				jwt = jwt || s.Sel.Name == "WithJwt"
				admin = admin || s.Sel.Name == "AdminOnly"
			}
			return true
		})
		list := call.Args[0]
		if wrap, ok := list.(*ast.CallExpr); ok {
			if selector(wrap.Fun) != "WithMiddlewares" {
				panic("unknown middleware wrapper")
			}
			name := wrap.Args[1].(*ast.Ident)
			for _, s := range g.funcs["RegisterHandlers"].Body.List {
				if a, ok := s.(*ast.AssignStmt); ok && g.info.ObjectOf(a.Lhs[0].(*ast.Ident)) == g.info.ObjectOf(name) {
					list = a.Rhs[0]
				}
			}
		}
		for _, item := range list.(*ast.CompositeLit).Elts {
			fields := map[string]ast.Expr{}
			for _, elem := range item.(*ast.CompositeLit).Elts {
				kv := elem.(*ast.KeyValueExpr)
				fields[kv.Key.(*ast.Ident).Name] = kv.Value
			}
			name := fields["Handler"].(*ast.CallExpr).Fun.(*ast.Ident).Name
			g.operation(strings.ToLower(g.str(fields["Method"])), g.str(fields["Path"]), name, jwt, admin)
		}
	}
	if len(g.paths) == 0 {
		panic("no routes")
	}
}

func media(schema obj) obj { return obj{"application/json": obj{"schema": schema}} }
func (g *generator) operation(method, path, name string, jwt, admin bool) {
	id := strings.TrimSuffix(name, "Handler")
	responses := obj{"default": obj{"description": "Application error. Middleware may return an empty body.", "content": media(obj{"$ref": "#/components/schemas/ErrorResponse"})}}
	op := obj{"operationId": id, "responses": responses}
	if jwt {
		op["security"] = []obj{{"bearerAuth": []string{}}}
	}
	if admin {
		op["x-admin-only"] = true
	}
	var params []obj
	parts := strings.Split(path, "/")
	for i, s := range parts {
		if key, ok := strings.CutPrefix(s, ":"); ok {
			kind := "string"
			if key == "id" || key == "collectorId" {
				kind = "integer"
			}
			params = append(params, obj{"in": "path", "name": key, "required": true, "schema": obj{"type": kind}})
			parts[i] = "{" + key + "}"
		}
	}
	path = strings.Join(parts, "/")
	ast.Inspect(g.funcs[name].Body, func(n ast.Node) bool {
		c, ok := n.(*ast.CallExpr)
		if !ok {
			return true
		}
		switch selector(c.Fun) {
		case "Parse":
			req := g.info.TypeOf(c.Args[1]).(*types.Pointer).Elem().(*types.Named)
			st := req.Underlying().(*types.Struct)
			body := false
			for i := 0; i < st.NumFields(); i++ {
				tags := reflect.StructTag(st.Tag(i))
				if tags.Get("json") != "" {
					body = true
				}
				if tag := tags.Get("form"); tag != "" {
					key, required := field(tag)
					params = append(params, obj{"in": "query", "name": key, "required": required, "schema": g.schema(st.Field(i).Type())})
				}
			}
			if body {
				op["requestBody"] = obj{"required": id != "ApproveSurveySubmission" && id != "PreviewApproveSurveySubmission", "content": media(g.schema(req))}
			}
		case "Get":
			if q, ok := c.Fun.(*ast.SelectorExpr).X.(*ast.CallExpr); ok && selector(q.Fun) == "Query" {
				key := g.str(c.Args[0])
				if key != "force" {
					panic("unmapped query " + key)
				}
				if !slices.ContainsFunc(params, func(p obj) bool { return p["name"] == key }) {
					params = append(params, obj{"in": "query", "name": key, "schema": obj{"type": "string", "enum": []string{"1", "0", "true", "false"}}})
				}
			}
		case "OkJsonCtx":
			responses["200"] = obj{"description": "OK", "content": media(g.schema(g.info.TypeOf(c.Args[2])))}
		case "WriteHeader":
			if constant.Val(g.info.Types[c.Args[0]].Value) != int64(204) {
				panic("unmapped status " + name)
			}
			responses["204"] = obj{"description": "No Content"}
		}
		return true
	})
	if len(params) > 0 {
		op["parameters"] = params
	}
	if g.paths[path] == nil {
		g.paths[path] = obj{}
	}
	if len(responses) != 2 || g.paths[path][method] != nil || g.seen[id] {
		panic("missing response or duplicate operation: " + id)
	}
	g.seen[id] = true
	g.paths[path][method] = op
}

func field(tag string) (string, bool) {
	parts := strings.Split(tag, ",")
	return parts[0], !slices.Contains(parts, "optional") && !slices.Contains(parts, "omitempty")
}

func (g *generator) schema(t types.Type) obj {
	switch v := types.Unalias(t).(type) {
	case *types.Pointer:
		return g.schema(v.Elem())
	case *types.Interface:
		return obj{}
	case *types.Basic:
		switch {
		case v.Info()&types.IsInteger != 0:
			return obj{"type": "integer"}
		case v.Info()&types.IsFloat != 0:
			return obj{"type": "number"}
		case v.Info()&types.IsString != 0:
			return obj{"type": "string"}
		case v.Info()&types.IsBoolean != 0:
			return obj{"type": "boolean"}
		}
	case *types.Slice:
		return obj{"type": "array", "items": g.schema(v.Elem())}
	case *types.Map:
		if v.Key().String() != "string" {
			panic(t.String())
		}
		return obj{"type": "object", "additionalProperties": g.schema(v.Elem())}
	case *types.Named:
		if v.String() == "encoding/json.RawMessage" {
			return obj{}
		}
		name := v.Obj().Name()
		if v.Obj().Pkg().Path() != "mindray/internal/types" {
			panic(v.String())
		}
		ref := obj{"$ref": "#/components/schemas/" + name}
		if _, ok := g.schemas[name]; ok {
			return ref
		}
		props := obj{}
		schema := obj{"type": "object", "properties": props}
		g.schemas[name] = schema // allow recursive trees
		var required []string
		st := v.Underlying().(*types.Struct)
		for i := 0; i < st.NumFields(); i++ {
			tags := reflect.StructTag(st.Tag(i))
			key, req := field(tags.Get("json"))
			if key == "-" || tags.Get("form") != "" || tags.Get("path") != "" {
				continue
			}
			if key == "" {
				panic("missing JSON tag: " + name + "." + st.Field(i).Name())
			}
			ft := st.Field(i).Type()
			property := g.schema(ft)
			// Optional pointer inputs accept explicit null. Omitted response
			// pointers are absent from JSON when tagged omitempty.
			if _, ptr := ft.(*types.Pointer); ptr && (strings.HasSuffix(name, "Request") || req) {
				property = obj{"anyOf": []obj{property, {"type": "null"}}}
			}
			props[key] = property
			if req {
				required = append(required, key)
			}
		}
		if len(required) > 0 {
			schema["required"] = required
		}
		return ref
	}
	panic("unsupported type " + t.String())
}
