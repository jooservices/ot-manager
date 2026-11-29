// Package fileimport validates the rows of the two Excel files (Approved OT list and attendance) that the
// browser reads, and turns the valid ones into rows ready to store. The server is the authority: a file with
// any error is refused as a whole, warnings never block.
package fileimport

import "github.com/jooservices/ot-manager/internal/store"

// Columns of the Approved OT list ("1 DS KY OT"), in file order.
var otColumns = []string{
	"#", "Họ và Tên", "Trạng thái", "Đơn Vị", "Ngày đăng ký", "Bắt đầu", "Kết thúc", "Số phút đăng ký",
	"Lý do tăng ca", "Diễn giải", "Người tạo", "Ngày tạo", "Ngày Duyệt", "Người Duyệt",
}

// Columns of the attendance report ("2 BCC"), in file order.
var attendanceColumns = []string{
	"Mã NV", "Họ và Tên", "Ngày", "Thứ", "Đăng ký", "Ca", "Ký hiệu", "TG Đến", "TG Về", "Ghi chú", "TG Làm việc",
	"OT ngày", "OT đêm", "Đi Muộn", "Về Sớm", "Đi muộn thực tế", "Về sớm thực tế", "TG làm đêm", "OT Ngày thường",
	"OT Ngày nghỉ", "OT Ngày lễ", "OT Đêm Ngày thường", "OT Đêm Ngày thường có OT ngày", "OT Đêm Ngày nghỉ",
	"OT Đêm Ngày lễ", "OT Ngày thường nghỉ bù", "OT Ngày nghỉ nghỉ bù", "OT Ngày lễ nghỉ bù",
	"OT Đêm Ngày thường nghỉ bù", "OT Đêm Ngày nghỉ nghỉ bù", "OT Đêm Ngày lễ nghỉ bù", "Nghỉ bù", "Nghỉ không lương",
	"Nghỉ ốm đau hưởng BHXH", "Nghỉ làm việc tại công trường", "Công tác", "Nghỉ hội họp", "Nghỉ ngừng việc",
	"Nghỉ bản thân kết hôn", "Nghỉ ma chay", "Nghỉ người thân kết hôn", "Nghỉ tai nạn lao động hưởng BHXH",
	"Nghỉ khám thai hưởng BHXH", "Nghỉ Thai sản", "Nghỉ phép thường niên", "Nghỉ ma chay 1N", "Thai sản nam",
	"Công ăn ca", "Ăn ca OT", "Địa điểm làm việc", "Ăn ca 12T", "Số giờ làm việc tại công trình",
	"Số giờ nghỉ hành kinh", "Số giờ nghỉ nuôi con nhỏ",
}

// otOptional are the columns of the OT list that a file may have: the ticked box of an overtime that is not clocked.
var otOptional = []string{"OT không chấm công"}

// OTNoClock is the place of that column in a stored row.
const OTNoClock = 14

// Required returns the columns a file of the given kind must have, in the order they are kept.
func Required(kind store.Kind) []string {
	if kind == store.KindOvertime {
		return otColumns
	}
	return attendanceColumns
}

// Optional returns the columns a file of the given kind may have, kept after the required ones.
func Optional(kind store.Kind) []string {
	if kind == store.KindOvertime {
		return otOptional
	}
	return nil
}

// Columns returns every column a stored row has: the required ones, then the optional ones.
func Columns(kind store.Kind) []string {
	return append(append([]string{}, Required(kind)...), Optional(kind)...)
}
