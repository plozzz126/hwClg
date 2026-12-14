-- Доработки по лабораторной Trust & Stay
-- Время съёмки фото фиксируется сервером, а не браузером
ALTER TABLE act_photos ADD COLUMN taken_at TEXT;
UPDATE act_photos SET taken_at = (SELECT created_at FROM booking_acts a WHERE a.id = act_photos.act_id) WHERE taken_at IS NULL;

-- Спор ссылается на конкретные фото из акта выезда (JSON-массив id)
ALTER TABLE disputes ADD COLUMN photo_ids TEXT NOT NULL DEFAULT '[]';
