-- +goose Up
-- Empty strings represent unknown details, consistent with the existing string API.
ALTER TABLE hospitals
    DROP CONSTRAINT hospitals_level_check,
    DROP CONSTRAINT hospitals_type_check,
    ADD CONSTRAINT hospitals_level_check CHECK (level IN ('', '三级甲等', '三级乙等', '二级甲等', '二级乙等', '一级')),
    ADD CONSTRAINT hospitals_type_check CHECK (type IN ('', '综合医院', '专科医院', '中医医院', '妇幼保健院'));

-- +goose Down
-- Require real values before downgrading. Never assign a grade just to pass a check.
ALTER TABLE hospitals
    DROP CONSTRAINT hospitals_level_check,
    DROP CONSTRAINT hospitals_type_check,
    ADD CONSTRAINT hospitals_level_check CHECK (level IN ('三级甲等', '三级乙等', '二级甲等', '二级乙等', '一级')),
    ADD CONSTRAINT hospitals_type_check CHECK (type IN ('综合医院', '专科医院', '中医医院', '妇幼保健院'));
