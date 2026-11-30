-- Questions asked now and then while the application is open; the person must pick the right answer to go on.
-- Options is a JSON list of texts, Answer is the text of the right one.
CREATE TABLE quiz_questions (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    text    TEXT NOT NULL,
    options TEXT NOT NULL,
    answer  TEXT NOT NULL
);

INSERT INTO quiz_questions (text, options, answer) VALUES
    ('NQC là gì ?', '["Nam Quốc Cang","Nhà quảng cáo","Network Queuing Client"]', 'Nam Quốc Cang'),
    ('730 là gì ?', '["Qualcomm Snapdragon 730","7h30m","Angel number"]', '7h30m'),
    ('Nếu lễ tân gọi bạn sẽ làm gì', '["Nha sĩ yêu cầu làm cho xong","Tắt máy","Không làm gì cả"]', 'Nha sĩ yêu cầu làm cho xong'),
    ('HTNT là gì', '["Hình tượng nghệ thuật","Hoàn trả nộp thừa","Hủ tiếu Nguyễn Trải"]', 'Hủ tiếu Nguyễn Trải');
