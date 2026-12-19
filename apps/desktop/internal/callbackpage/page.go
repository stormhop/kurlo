package callbackpage

import (
	"bytes"
	"html/template"
)

type pageData struct {
	Title  string
	Detail string
	OK     bool
	Close  bool
}

var pageTemplate = template.Must(template.New("callback").Parse(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{{.Title}}</title><style>
*{box-sizing:border-box}html,body{min-width:280px;min-height:100%;margin:0}body{display:grid;place-items:center;min-height:100vh;padding:1.5rem;background:#111113;color:#ececef;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}main{width:min(100%,26rem);padding:2rem;text-align:center}.mark{display:grid;width:3rem;height:3rem;place-items:center;margin:0 auto 1.25rem;border:1px solid #2d2d32;border-radius:50%;color:{{if .OK}}#3fb950{{else}}#f85149{{end}};font-size:1.5rem}h1{margin:0 0 .5rem;font-size:1.25rem;font-weight:600;line-height:1.35}p{margin:0;color:#b1b1ba;font-size:.875rem;line-height:1.5;overflow-wrap:anywhere}.brand{margin-top:2rem;color:#85858e;font-size:.8rem;letter-spacing:.04em}</style></head><body><main><div class="mark" aria-hidden="true">{{if .OK}}&#10003;{{else}}&#10007;{{end}}</div><h1>{{.Title}}</h1><p>{{.Detail}}</p><div class="brand">KURLO</div></main>{{if .Close}}<script>setTimeout(function(){window.close()},1500)</script>{{end}}</body></html>`))

func Render(ok bool, title, detail string, close bool) string {
	var output bytes.Buffer
	_ = pageTemplate.Execute(&output, pageData{Title: title, Detail: detail, OK: ok, Close: close})
	return output.String()
}
