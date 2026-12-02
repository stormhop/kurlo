package api

import (
	"testing"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func TestAssertionsAddedFromResponseFieldsPass(t *testing.T) {
	resp := model.HttpResponse{StatusCode: 200, Body: `{"a b":{"c.d":{"e]f":"42"}},"padded":" x ","empty":"","lines":"a\nb","none":null,"list":[1,2],"price":12.50,"ok":true}`}
	rows := []model.Assertion{
		{Target: `body["a b"]["c.d"].e]f`, Operator: "eq", Value: `"42"`},
		{Target: "body.padded", Operator: "eq", Value: `" x "`},
		{Target: "body.empty", Operator: "eq", Value: `""`},
		{Target: "body.lines", Operator: "eq", Value: `"a\nb"`},
		{Target: "body.none", Operator: "eq", Value: "null"},
		{Target: "body.list", Operator: "length", Value: "2"},
		{Target: "body.list[1]", Operator: "eq", Value: "2"},
		{Target: "body.price", Operator: "eq", Value: "12.5"},
		{Target: "body.ok", Operator: "eq", Value: "true"},
	}
	for i := range rows {
		rows[i].Enabled = true
	}
	for _, result := range runAssertions(rows, resp) {
		if !result.Passed {
			t.Errorf("%s: %s", result.Name, result.Error)
		}
	}
}
