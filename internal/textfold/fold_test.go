package textfold

import "testing"

func TestFold(t *testing.T) {
	cases := map[string]string{
		"NGUYỄN VĂN ĐỨC": "nguyen van duc",
		"Nguyễn Văn Đức": "nguyen van duc",
		"đặng":           "dang",
		"Plain 123":      "plain 123",
		"":               "",
	}
	for in, want := range cases {
		if got := Fold(in); got != want {
			t.Errorf("Fold(%q) = %q, want %q", in, got, want)
		}
	}
}
