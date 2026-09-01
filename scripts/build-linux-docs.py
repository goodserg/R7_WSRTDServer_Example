from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK, WD_LINE_SPACING
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


BLUE = "2E74B5"
DARK_BLUE = "1F4D78"
INK = "0B2545"
MUTED = "5B6573"
LIGHT_BLUE = "E8EEF5"
LIGHT_GRAY = "F4F6F9"
GOLD_FILL = "FFF4D6"
RED_FILL = "FDECEC"
RED = "B42318"
GREEN = "16794A"
WHITE = "FFFFFF"
BLACK = "111827"

PAGE_WIDTH_DXA = 12240
PAGE_HEIGHT_DXA = 15840
CONTENT_WIDTH_DXA = 9360
TABLE_INDENT_DXA = 120


def find_font(bold: bool = False, mono: bool = False) -> str:
    windows_fonts = Path("C:/Windows/Fonts")
    candidates = (
        ["consolab.ttf", "DejaVuSansMono-Bold.ttf"]
        if mono and bold
        else ["consola.ttf", "DejaVuSansMono.ttf"]
        if mono
        else ["segoeuib.ttf", "arialbd.ttf", "DejaVuSans-Bold.ttf"]
        if bold
        else ["segoeui.ttf", "arial.ttf", "DejaVuSans.ttf"]
    )
    for name in candidates:
        path = windows_fonts / name
        if path.exists():
            return str(path)
    return candidates[-1]


def font(size: int, bold: bool = False, mono: bool = False) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(find_font(bold=bold, mono=mono), size=size)


def rounded_box(draw: ImageDraw.ImageDraw, box: tuple[int, int, int, int], fill: str, outline: str) -> None:
    draw.rounded_rectangle(box, radius=12, fill=fill, outline=outline, width=2)


def draw_window(title: str, width: int = 1600, height: int = 900) -> tuple[Image.Image, ImageDraw.ImageDraw]:
    image = Image.new("RGB", (width, height), "#EEF2F7")
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((35, 28, width - 35, height - 28), radius=18, fill="#FFFFFF", outline="#CCD5E0", width=3)
    draw.rounded_rectangle((35, 28, width - 35, 110), radius=18, fill="#17324D")
    draw.rectangle((35, 80, width - 35, 110), fill="#17324D")
    draw.ellipse((64, 57, 84, 77), fill="#EF4444")
    draw.ellipse((95, 57, 115, 77), fill="#F59E0B")
    draw.ellipse((126, 57, 146, 77), fill="#22C55E")
    draw.text((178, 52), title, font=font(30, bold=True), fill="#FFFFFF")
    return image, draw


def save_folder_image(path: Path) -> None:
    image, draw = draw_window("Папка тестового пакета Linux")
    draw.text((85, 145), "После распаковки в корне должны быть эти файлы", font=font(33, bold=True), fill="#17324D")
    rows = [
        ("RUN_R7_RTD_TEST.sh", "Запуск и автоматическая проверка", "#DDEBFA"),
        ("r7-rtd-test-1000x100.xlsx", "Тестовая таблица", "#E4F5EC"),
        ("README_START.docx", "Эта пошаговая инструкция", "#FFF2CC"),
        ("service", "Автономный сервис и встроенный Node.js", "#F1E8FF"),
        ("docs", "Инструкции, контрольные суммы и лицензии", "#F3F4F6"),
        ("source-code", "Исходный код для разработчиков", "#F3F4F6"),
    ]
    y = 225
    for name, description, fill in rows:
        rounded_box(draw, (85, y, 1515, y + 82), fill, "#CBD5E1")
        draw.text((115, y + 19), name, font=font(27, bold=True), fill="#0F2740")
        draw.text((720, y + 22), description, font=font(24), fill="#334155")
        y += 94
    image.save(path)


def save_unpack_image(path: Path) -> None:
    image, draw = draw_window("Распаковка архива")
    draw.text((90, 150), "1", font=font(66, bold=True), fill="#2E74B5")
    draw.text((165, 168), "Найдите ZIP-файл в папке «Загрузки»", font=font(34, bold=True), fill="#17324D")
    rounded_box(draw, (90, 260, 1510, 390), "#F8FAFC", "#CBD5E1")
    draw.text((125, 300), "R7_RTD_WebSocket_TestPackage_Linux_x64_Offline_Source_2026-09-01-r4.zip", font=font(25, bold=True), fill="#111827")
    draw.text((90, 455), "2", font=font(66, bold=True), fill="#2E74B5")
    draw.text((165, 473), "Нажмите правой кнопкой и выберите «Распаковать»", font=font(34, bold=True), fill="#17324D")
    rounded_box(draw, (330, 580, 1260, 735), "#FFFFFF", "#94A3B8")
    draw.text((385, 616), "Распаковать сюда", font=font(32, bold=True), fill="#111827")
    draw.text((385, 670), "или «Извлечь в папку…»", font=font(27), fill="#475569")
    draw.text((90, 800), "Запускайте файл только из распакованной папки, не из окна архива.", font=font(28, bold=True), fill="#B42318")
    image.save(path)


def save_launch_image(path: Path) -> None:
    image, draw = draw_window("Запуск теста")
    draw.text((90, 150), "Откройте распакованную папку", font=font(34, bold=True), fill="#17324D")
    rounded_box(draw, (90, 225, 1510, 335), "#DDEBFA", "#2E74B5")
    draw.text((135, 260), "RUN_R7_RTD_TEST.sh", font=font(34, bold=True), fill="#0F2740")
    draw.text((90, 405), "Обычный способ", font=font(28, bold=True), fill="#16794A")
    draw.text((90, 455), "Дважды щёлкните по файлу и выберите «Запустить в терминале».", font=font(28), fill="#1F2937")
    draw.text((90, 555), "Если двойной щелчок не запускает файл", font=font(28, bold=True), fill="#B45309")
    rounded_box(draw, (90, 615, 1510, 735), "#111827", "#111827")
    draw.text((130, 650), "bash RUN_R7_RTD_TEST.sh", font=font(31, bold=True, mono=True), fill="#E5F2FF")
    draw.text((90, 790), "Права администратора и команда sudo не нужны.", font=font(27, bold=True), fill="#334155")
    image.save(path)


def save_warning_image(path: Path) -> None:
    image, draw = draw_window("Терминал: Р7 уже открыт")
    draw.rectangle((70, 125, 1530, 845), fill="#111827")
    lines = [
        ("============================================================", "#E5E7EB", False),
        ("  ВНИМАНИЕ: РЕДАКТОР Р7 БУДЕТ ПЕРЕЗАПУЩЕН", "#FCD34D", True),
        ("============================================================", "#E5E7EB", False),
        ("", "#E5E7EB", False),
        ("Сохраните все нужные документы в Р7.", "#FCA5A5", True),
        ("После настройки Р7 будет открыт заново с тестовой таблицей.", "#E5E7EB", False),
        ("", "#E5E7EB", False),
        ("Когда документы сохранены, нажмите ENTER.", "#93C5FD", True),
    ]
    y = 175
    for value, color, bold in lines:
        draw.text((110, y), value, font=font(27, bold=bold, mono=True), fill=color)
        y += 70
    draw.text((110, 790), "Это окно появляется только тогда, когда процессы Р7 действительно найдены.", font=font(22, bold=True), fill="#E5E7EB")
    image.save(path)


def save_success_image(path: Path) -> None:
    image, draw = draw_window("Терминал: сервис проверен")
    draw.rectangle((70, 125, 1530, 845), fill="#111827")
    lines = [
        ("Р7 RTD: тест для Linux x86_64", "#FFFFFF"),
        ("Открытые процессы редактора Р7 не найдены. Закрывать нечего.", "#CBD5E1"),
        ("Настраиваются параметры RTD для Р7...", "#CBD5E1"),
        ("Порт 8765 свободен перед запуском сервиса.", "#CBD5E1"),
        ("Процесс сервиса запущен. PID: 24817", "#CBD5E1"),
        ("Сервис запущен и отвечает: http://127.0.0.1:8765/health", "#86EFAC"),
        ("Открывается таблица. Ожидается подключение Р7 до 120 секунд.", "#93C5FD"),
        ("Р7 подключился по gRPC: соединений 1, переменных 500.", "#86EFAC"),
        ("ГОТОВО. Р7 зарегистрировал формулы RTD/ДРВ.", "#86EFAC"),
    ]
    y = 165
    for value, color in lines:
        draw.text((105, y), value, font=font(24, bold=(color != "#CBD5E1"), mono=True), fill=color)
        y += 78
    image.save(path)


def save_sheet_image(path: Path) -> None:
    image, draw = draw_window("Р7-Офис: тестовая таблица")
    left, top, right, bottom = 70, 125, 1530, 845
    draw.rectangle((left, top, right, bottom), fill="#FFFFFF", outline="#94A3B8", width=2)
    col_widths = [120, 210, 210, 210, 210, 210]
    x_values = [left]
    for width in col_widths:
        x_values.append(x_values[-1] + width)
    x_values.append(right)
    row_height = 58
    for row in range(12):
        y = top + row * row_height
        draw.line((left, y, right, y), fill="#CBD5E1", width=1)
    for x in x_values:
        draw.line((x, top, x, bottom), fill="#CBD5E1", width=1)
    draw.rectangle((left, top, right, top + row_height), fill="#FDECEC")
    draw.text((left + 15, top + 13), "ПЕРВЫЕ 500 ЯЧЕЕК: ДАННЫЕ МОГУТ ПОЯВИТЬСЯ ПРИМЕРНО ЧЕРЕЗ 2 МИНУТЫ", font=font(23, bold=True), fill="#B42318")
    headers = ["Код", "param001", "param002", "param003", "param004", "param005"]
    y = top + row_height + 13
    for index, value in enumerate(headers):
        draw.text((x_values[index] + 12, y), value, font=font(21, bold=True), fill="#17324D")
    for row in range(2, 11):
        y = top + row * row_height + 14
        draw.text((left + 12, y), f"item{row - 1:04d}", font=font(19), fill="#334155")
        for col in range(1, 6):
            value = f"{(row * 137 + col * 83) % 10000 / 100:.2f}"
            draw.text((x_values[col] + 35, y), value, font=font(20, bold=True), fill="#16794A")
    draw.text((84, 858), "Числа в ячейках меняются каждые 2 секунды после установления RTD-соединения.", font=font(24, bold=True), fill="#17324D")
    image.save(path)


def save_logs_image(path: Path) -> None:
    image, draw = draw_window("Папка logs: что отправить разработчику")
    rows = [
        ("run-20260901-143000.log", "Все этапы запуска и итоговая диагностика"),
        ("service-20260901-143000.out.log", "Обычные сообщения Node.js-сервиса"),
        ("service-20260901-143000.err.log", "Ошибки Node.js-сервиса"),
        ("editor-20260901-143000.out.log", "Обычный вывод редактора Р7"),
        ("editor-20260901-143000.err.log", "Ошибки запуска редактора Р7"),
    ]
    y = 145
    for name, description in rows:
        rounded_box(draw, (90, y, 1510, y + 95), "#F8FAFC", "#CBD5E1")
        draw.text((125, y + 12), name, font=font(24, bold=True, mono=True), fill="#17324D")
        draw.text((125, y + 52), description, font=font(21), fill="#475569")
        y += 112
    rounded_box(draw, (90, 725, 1510, 820), "#FFF4D6", "#D99A00")
    draw.text((125, 752), "При ошибке отправьте разработчику всю папку logs.", font=font(29, bold=True), fill="#7A5A00")
    image.save(path)


def save_architecture_image(path: Path) -> None:
    image = Image.new("RGB", (1800, 760), "#FFFFFF")
    draw = ImageDraw.Draw(image)
    draw.text((70, 45), "Путь данных в Linux-пакете", font=font(42, bold=True), fill="#17324D")
    boxes = [
        (70, 220, 430, 475, "Таблица Р7", "500 активных формул\nсетка до 1000 × 100", "#DDEBFA"),
        (535, 220, 900, 475, "Нативный модуль Р7", "Локальный прокси\n127.0.0.1:8766", "#FFF2CC"),
        (1005, 220, 1370, 475, "Node.js-сервис", "gRPC h2c + HTTP\n127.0.0.1:8765", "#E4F5EC"),
        (1475, 220, 1730, 475, "Генератор", "Случайные числа\nкаждые 2 с", "#F1E8FF"),
    ]
    for x1, y1, x2, y2, title, detail, fill in boxes:
        rounded_box(draw, (x1, y1, x2, y2), fill, "#94A3B8")
        draw.text((x1 + 28, y1 + 35), title, font=font(28, bold=True), fill="#17324D")
        lines = detail.split("\n")
        for index, line in enumerate(lines):
            draw.text((x1 + 28, y1 + 105 + index * 48), line, font=font(23), fill="#334155")
    for start, end in [((430, 348), (535, 348)), ((900, 348), (1005, 348)), ((1370, 348), (1475, 348))]:
        draw.line((*start, *end), fill="#2E74B5", width=8)
        draw.polygon([(end[0], end[1]), (end[0] - 25, end[1] - 17), (end[0] - 25, end[1] + 17)], fill="#2E74B5")
    draw.text((765, 545), "UniExchange: регистрация cmd 1/2", font=font(22, bold=True, mono=True), fill="#2E74B5")
    draw.line((1005, 590, 535, 590), fill="#16794A", width=7)
    draw.polygon([(535, 590), (560, 573), (560, 607)], fill="#16794A")
    draw.text((630, 620), "EventResponse: hash + новое значение", font=font(23, bold=True), fill="#16794A")
    image.save(path)


def build_images(output_dir: Path) -> dict[str, Path]:
    output_dir.mkdir(parents=True, exist_ok=True)
    files = {
        "folder": output_dir / "01-package-root.png",
        "unpack": output_dir / "02-unpack.png",
        "launch": output_dir / "03-launch.png",
        "warning": output_dir / "04-r7-warning.png",
        "success": output_dir / "05-service-ready.png",
        "sheet": output_dir / "06-sheet-data.png",
        "logs": output_dir / "07-logs.png",
        "architecture": output_dir / "08-architecture.png",
    }
    save_folder_image(files["folder"])
    save_unpack_image(files["unpack"])
    save_launch_image(files["launch"])
    save_warning_image(files["warning"])
    save_success_image(files["success"])
    save_sheet_image(files["sheet"])
    save_logs_image(files["logs"])
    save_architecture_image(files["architecture"])
    return files


def set_run_font(run, name: str = "Calibri", size: float | None = None, color: str | None = None, bold: bool | None = None, italic: bool | None = None) -> None:
    run.font.name = name
    run._element.get_or_add_rPr().rFonts.set(qn("w:ascii"), name)
    run._element.get_or_add_rPr().rFonts.set(qn("w:hAnsi"), name)
    run._element.get_or_add_rPr().rFonts.set(qn("w:eastAsia"), name)
    if size is not None:
        run.font.size = Pt(size)
    if color is not None:
        run.font.color.rgb = RGBColor.from_string(color)
    if bold is not None:
        run.bold = bold
    if italic is not None:
        run.italic = italic


def set_cell_shading(cell, fill: str) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    shading = tc_pr.find(qn("w:shd"))
    if shading is None:
        shading = OxmlElement("w:shd")
        tc_pr.append(shading)
    shading.set(qn("w:fill"), fill)


def set_cell_margins(cell, top: int = 80, start: int = 120, bottom: int = 80, end: int = 120) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    tc_mar = tc_pr.first_child_found_in("w:tcMar")
    if tc_mar is None:
        tc_mar = OxmlElement("w:tcMar")
        tc_pr.append(tc_mar)
    for margin, value in (("top", top), ("start", start), ("bottom", bottom), ("end", end)):
        node = tc_mar.find(qn(f"w:{margin}"))
        if node is None:
            node = OxmlElement(f"w:{margin}")
            tc_mar.append(node)
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")


def set_table_geometry(table, widths: list[int], indent: int = TABLE_INDENT_DXA) -> None:
    total = sum(widths)
    table.alignment = WD_TABLE_ALIGNMENT.LEFT
    table.autofit = False
    tbl_pr = table._tbl.tblPr
    tbl_w = tbl_pr.find(qn("w:tblW"))
    if tbl_w is None:
        tbl_w = OxmlElement("w:tblW")
        tbl_pr.append(tbl_w)
    tbl_w.set(qn("w:w"), str(total))
    tbl_w.set(qn("w:type"), "dxa")
    tbl_ind = tbl_pr.find(qn("w:tblInd"))
    if tbl_ind is None:
        tbl_ind = OxmlElement("w:tblInd")
        tbl_pr.append(tbl_ind)
    tbl_ind.set(qn("w:w"), str(indent))
    tbl_ind.set(qn("w:type"), "dxa")
    layout = tbl_pr.find(qn("w:tblLayout"))
    if layout is None:
        layout = OxmlElement("w:tblLayout")
        tbl_pr.append(layout)
    layout.set(qn("w:type"), "fixed")
    grid = table._tbl.tblGrid
    for child in list(grid):
        grid.remove(child)
    for width in widths:
        col = OxmlElement("w:gridCol")
        col.set(qn("w:w"), str(width))
        grid.append(col)
    for row in table.rows:
        for index, cell in enumerate(row.cells):
            width = widths[index]
            cell.width = Inches(width / 1440)
            tc_pr = cell._tc.get_or_add_tcPr()
            tc_w = tc_pr.find(qn("w:tcW"))
            if tc_w is None:
                tc_w = OxmlElement("w:tcW")
                tc_pr.append(tc_w)
            tc_w.set(qn("w:w"), str(width))
            tc_w.set(qn("w:type"), "dxa")
            set_cell_margins(cell)


def set_paragraph_border(paragraph, color: str, side: str = "left", size: int = 14, space: int = 8) -> None:
    p_pr = paragraph._p.get_or_add_pPr()
    p_bdr = p_pr.find(qn("w:pBdr"))
    if p_bdr is None:
        p_bdr = OxmlElement("w:pBdr")
        p_pr.append(p_bdr)
    border = OxmlElement(f"w:{side}")
    border.set(qn("w:val"), "single")
    border.set(qn("w:sz"), str(size))
    border.set(qn("w:space"), str(space))
    border.set(qn("w:color"), color)
    p_bdr.append(border)


def set_paragraph_shading(paragraph, fill: str) -> None:
    p_pr = paragraph._p.get_or_add_pPr()
    shading = p_pr.find(qn("w:shd"))
    if shading is None:
        shading = OxmlElement("w:shd")
        p_pr.append(shading)
    shading.set(qn("w:fill"), fill)


def add_page_field(paragraph) -> None:
    run = paragraph.add_run()
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    instruction = OxmlElement("w:instrText")
    instruction.set(qn("xml:space"), "preserve")
    instruction.text = " PAGE "
    separate = OxmlElement("w:fldChar")
    separate.set(qn("w:fldCharType"), "separate")
    text = OxmlElement("w:t")
    text.text = "1"
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    run._r.extend([begin, instruction, separate, text, end])
    set_run_font(run, size=9, color=MUTED)


def add_numbering_definition(doc: Document, ordered: bool) -> int:
    numbering = doc.part.numbering_part.element
    existing_abstract = [int(item.get(qn("w:abstractNumId"))) for item in numbering.findall(qn("w:abstractNum"))]
    existing_nums = [int(item.get(qn("w:numId"))) for item in numbering.findall(qn("w:num"))]
    abstract_id = max(existing_abstract, default=0) + 1
    num_id = max(existing_nums, default=0) + 1

    abstract = OxmlElement("w:abstractNum")
    abstract.set(qn("w:abstractNumId"), str(abstract_id))
    multi = OxmlElement("w:multiLevelType")
    multi.set(qn("w:val"), "singleLevel")
    abstract.append(multi)
    level = OxmlElement("w:lvl")
    level.set(qn("w:ilvl"), "0")
    start = OxmlElement("w:start")
    start.set(qn("w:val"), "1")
    level.append(start)
    num_fmt = OxmlElement("w:numFmt")
    num_fmt.set(qn("w:val"), "decimal" if ordered else "bullet")
    level.append(num_fmt)
    level_text = OxmlElement("w:lvlText")
    level_text.set(qn("w:val"), "%1." if ordered else "•")
    level.append(level_text)
    level_jc = OxmlElement("w:lvlJc")
    level_jc.set(qn("w:val"), "left")
    level.append(level_jc)
    p_pr = OxmlElement("w:pPr")
    tabs = OxmlElement("w:tabs")
    tab = OxmlElement("w:tab")
    tab.set(qn("w:val"), "num")
    tab.set(qn("w:pos"), "269")
    tabs.append(tab)
    p_pr.append(tabs)
    indent = OxmlElement("w:ind")
    indent.set(qn("w:left"), "540")
    indent.set(qn("w:hanging"), "271")
    p_pr.append(indent)
    spacing = OxmlElement("w:spacing")
    spacing.set(qn("w:after"), "80")
    spacing.set(qn("w:line"), "300")
    spacing.set(qn("w:lineRule"), "auto")
    p_pr.append(spacing)
    level.append(p_pr)
    r_pr = OxmlElement("w:rPr")
    fonts = OxmlElement("w:rFonts")
    fonts.set(qn("w:ascii"), "Calibri")
    fonts.set(qn("w:hAnsi"), "Calibri")
    r_pr.append(fonts)
    level.append(r_pr)
    abstract.append(level)
    numbering.append(abstract)

    num = OxmlElement("w:num")
    num.set(qn("w:numId"), str(num_id))
    abstract_ref = OxmlElement("w:abstractNumId")
    abstract_ref.set(qn("w:val"), str(abstract_id))
    num.append(abstract_ref)
    numbering.append(num)
    return num_id


def apply_number(paragraph, num_id: int) -> None:
    p_pr = paragraph._p.get_or_add_pPr()
    num_pr = OxmlElement("w:numPr")
    level = OxmlElement("w:ilvl")
    level.set(qn("w:val"), "0")
    num = OxmlElement("w:numId")
    num.set(qn("w:val"), str(num_id))
    num_pr.extend([level, num])
    p_pr.append(num_pr)


def restart_numbering(doc: Document, base_num_id: int) -> int:
    numbering = doc.part.numbering_part.element
    base_num = next(
        item for item in numbering.findall(qn("w:num"))
        if int(item.get(qn("w:numId"))) == base_num_id
    )
    abstract_id = base_num.find(qn("w:abstractNumId")).get(qn("w:val"))
    existing_nums = [int(item.get(qn("w:numId"))) for item in numbering.findall(qn("w:num"))]
    num_id = max(existing_nums, default=0) + 1
    num = OxmlElement("w:num")
    num.set(qn("w:numId"), str(num_id))
    abstract_ref = OxmlElement("w:abstractNumId")
    abstract_ref.set(qn("w:val"), abstract_id)
    num.append(abstract_ref)
    level_override = OxmlElement("w:lvlOverride")
    level_override.set(qn("w:ilvl"), "0")
    start_override = OxmlElement("w:startOverride")
    start_override.set(qn("w:val"), "1")
    level_override.append(start_override)
    num.append(level_override)
    numbering.append(num)
    return num_id


def configure_document(doc: Document, running_title: str) -> tuple[int, int]:
    section = doc.sections[0]
    section.page_width = Inches(8.5)
    section.page_height = Inches(11)
    section.top_margin = Inches(1)
    section.right_margin = Inches(1)
    section.bottom_margin = Inches(1)
    section.left_margin = Inches(1)
    section.header_distance = Inches(0.492)
    section.footer_distance = Inches(0.492)

    styles = doc.styles
    normal = styles["Normal"]
    normal.font.name = "Calibri"
    normal._element.rPr.rFonts.set(qn("w:ascii"), "Calibri")
    normal._element.rPr.rFonts.set(qn("w:hAnsi"), "Calibri")
    normal.font.size = Pt(11)
    normal.paragraph_format.space_before = Pt(0)
    normal.paragraph_format.space_after = Pt(6)
    normal.paragraph_format.line_spacing = 1.25

    for style_name, size, color, before, after in (
        ("Heading 1", 16, BLUE, 18, 10),
        ("Heading 2", 13, BLUE, 14, 7),
        ("Heading 3", 12, DARK_BLUE, 10, 5),
    ):
        style = styles[style_name]
        style.font.name = "Calibri"
        style._element.rPr.rFonts.set(qn("w:ascii"), "Calibri")
        style._element.rPr.rFonts.set(qn("w:hAnsi"), "Calibri")
        style.font.size = Pt(size)
        style.font.bold = True
        style.font.color.rgb = RGBColor.from_string(color)
        style.paragraph_format.space_before = Pt(before)
        style.paragraph_format.space_after = Pt(after)
        style.paragraph_format.keep_with_next = True

    header = section.header
    paragraph = header.paragraphs[0]
    paragraph.alignment = WD_ALIGN_PARAGRAPH.LEFT
    paragraph.paragraph_format.space_after = Pt(0)
    run = paragraph.add_run(running_title)
    set_run_font(run, size=9, color=MUTED, bold=True)

    footer = section.footer
    paragraph = footer.paragraphs[0]
    paragraph.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    paragraph.paragraph_format.space_before = Pt(0)
    run = paragraph.add_run("Страница ")
    set_run_font(run, size=9, color=MUTED)
    add_page_field(paragraph)

    return add_numbering_definition(doc, True), add_numbering_definition(doc, False)


def add_title(doc: Document, kicker: str, title: str, subtitle: str) -> None:
    kicker_p = doc.add_paragraph()
    kicker_p.paragraph_format.space_after = Pt(5)
    run = kicker_p.add_run(kicker.upper())
    set_run_font(run, size=10, color=BLUE, bold=True)
    title_p = doc.add_paragraph()
    title_p.paragraph_format.space_after = Pt(8)
    title_p.paragraph_format.keep_with_next = True
    run = title_p.add_run(title)
    set_run_font(run, size=28, color=INK, bold=True)
    subtitle_p = doc.add_paragraph()
    subtitle_p.paragraph_format.space_after = Pt(18)
    run = subtitle_p.add_run(subtitle)
    set_run_font(run, size=13, color=MUTED)
    rule = doc.add_paragraph()
    rule.paragraph_format.space_after = Pt(16)
    set_paragraph_border(rule, BLUE, side="bottom", size=18, space=2)


def add_heading(doc: Document, text: str, level: int = 1) -> None:
    paragraph = doc.add_paragraph(text, style=f"Heading {level}")
    paragraph.paragraph_format.keep_with_next = True
    if getattr(doc, "_pending_page_break", False):
        paragraph.paragraph_format.page_break_before = True
        doc._pending_page_break = False


def add_body(doc: Document, text: str, bold_prefix: str | None = None) -> None:
    paragraph = doc.add_paragraph()
    if bold_prefix and text.startswith(bold_prefix):
        run = paragraph.add_run(bold_prefix)
        set_run_font(run, bold=True)
        run = paragraph.add_run(text[len(bold_prefix):])
        set_run_font(run)
    else:
        run = paragraph.add_run(text)
        set_run_font(run)


def add_list(doc: Document, items: list[str], num_id: int) -> None:
    num_id = restart_numbering(doc, num_id)
    for item in items:
        paragraph = doc.add_paragraph()
        apply_number(paragraph, num_id)
        run = paragraph.add_run(item)
        set_run_font(run)


def add_callout(doc: Document, text: str, kind: str = "info") -> None:
    colors = {
        "info": (LIGHT_BLUE, BLUE),
        "warn": (GOLD_FILL, "D99A00"),
        "error": (RED_FILL, RED),
        "success": ("E4F5EC", GREEN),
    }
    fill, border = colors[kind]
    table = doc.add_table(rows=1, cols=1)
    set_table_geometry(table, [CONTENT_WIDTH_DXA])
    cell = table.cell(0, 0)
    cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
    set_cell_shading(cell, fill)
    paragraph = cell.paragraphs[0]
    paragraph.paragraph_format.space_before = Pt(4)
    paragraph.paragraph_format.space_after = Pt(4)
    set_paragraph_border(paragraph, border, size=18, space=10)
    run = paragraph.add_run(text)
    set_run_font(run, size=10.5, color=INK, bold=True)


def add_code(doc: Document, text: str) -> None:
    paragraph = doc.add_paragraph()
    paragraph.paragraph_format.left_indent = Inches(0.12)
    paragraph.paragraph_format.right_indent = Inches(0.05)
    paragraph.paragraph_format.space_before = Pt(3)
    paragraph.paragraph_format.space_after = Pt(7)
    set_paragraph_shading(paragraph, LIGHT_GRAY)
    set_paragraph_border(paragraph, "C9D2DC", size=8, space=6)
    for index, line in enumerate(text.splitlines()):
        if index:
            paragraph.add_run().add_break()
        run = paragraph.add_run(line)
        set_run_font(run, name="Consolas", size=9.2, color=BLACK)


def add_picture(doc: Document, path: Path, caption: str, width: float = 6.2) -> None:
    paragraph = doc.add_paragraph()
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    paragraph.paragraph_format.keep_with_next = True
    run = paragraph.add_run()
    run.add_picture(str(path), width=Inches(width))
    caption_p = doc.add_paragraph()
    caption_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    caption_p.paragraph_format.space_before = Pt(4)
    caption_p.paragraph_format.space_after = Pt(8)
    run = caption_p.add_run(caption)
    set_run_font(run, size=9, color=MUTED, italic=True)


def add_table(doc: Document, headers: list[str], rows: list[list[str]], widths: list[int]) -> None:
    table = doc.add_table(rows=1, cols=len(headers))
    table.style = "Table Grid"
    set_table_geometry(table, widths)
    for index, header in enumerate(headers):
        cell = table.rows[0].cells[index]
        set_cell_shading(cell, LIGHT_BLUE)
        run = cell.paragraphs[0].add_run(header)
        set_run_font(run, size=10, color=INK, bold=True)
    for row_data in rows:
        cells = table.add_row().cells
        for index, value in enumerate(row_data):
            run = cells[index].paragraphs[0].add_run(value)
            set_run_font(run, size=9.5, color=BLACK)
    set_table_geometry(table, widths)


def page_break(doc: Document) -> None:
    # Содержимое распределяется автоматически: принудительные разрывы рядом с
    # крупными таблицами и рисунками дают пустые страницы в Word и LibreOffice.
    return


def build_user_guide(output: Path, images: dict[str, Path]) -> None:
    doc = Document()
    ordered, bullets = configure_document(doc, "Р7 RTD | Инструкция пользователя | Linux x86_64")
    add_title(
        doc,
        "Пошаговая инструкция",
        "Запуск тестового RTD-сервиса в Linux",
        "Автономный пакет для Р7-Офис. Версия от 1 сентября 2026 года.",
    )
    add_callout(doc, "Самое короткое объяснение: распакуйте архив, запустите RUN_R7_RTD_TEST.sh, дождитесь открытия таблицы.", "success")
    add_heading(doc, "Три действия", 1)
    add_list(
        doc,
        [
            "Распакуйте ZIP-архив в обычную папку.",
            "Запустите файл RUN_R7_RTD_TEST.sh.",
            "Дождитесь открытия таблицы и сообщения, что Р7 зарегистрировал формулы.",
        ],
        ordered,
    )
    add_picture(doc, images["folder"], "Рисунок 1. Файлы в корне распакованного пакета.", width=5.9)

    page_break(doc)
    add_heading(doc, "Шаг 1. Распакуйте архив", 1)
    add_callout(doc, "Важно: установленная Linux-версия Р7 должна содержать нативную поддержку функции ДРВ/RTD. Пакет не добавляет этот модуль в редактор.", "warn")
    add_body(doc, "Откройте папку, куда был загружен ZIP-файл. Обычно это папка «Загрузки».")
    add_list(
        doc,
        [
            "Нажмите на ZIP-файл правой кнопкой мыши.",
            "Выберите «Распаковать», «Извлечь» или похожую команду вашего Linux.",
            "Откройте появившуюся папку R7_RTD_WebSocket_TestPackage_Linux_x64.",
        ],
        ordered,
    )
    add_picture(doc, images["unpack"], "Рисунок 2. Архив нужно сначала полностью распаковать.")
    add_callout(doc, "Не запускайте скрипт прямо из окна ZIP-архива: тогда он не увидит сервис и тестовую таблицу.", "error")

    page_break(doc)
    add_heading(doc, "Шаг 2. Запустите тест", 1)
    add_body(doc, "В распакованной папке найдите файл RUN_R7_RTD_TEST.sh.")
    add_picture(doc, images["launch"], "Рисунок 3. Два способа запуска.")
    add_heading(doc, "Если двойной щелчок не сработал", 2)
    add_body(doc, "Откройте терминал в этой папке и выполните одну команду:")
    add_code(doc, "bash RUN_R7_RTD_TEST.sh")
    add_callout(doc, "Команды sudo и установка программ не требуются. Сервис использует Node.js, уже лежащий внутри пакета.", "info")

    page_break(doc)
    add_heading(doc, "Если Р7 уже открыт", 1)
    add_body(doc, "Скрипт сначала проверяет, есть ли у текущего пользователя открытые процессы Р7.")
    add_list(
        doc,
        [
            "Если Р7 не запущен, вопрос о закрытии не появляется.",
            "Если Р7 запущен, сохраните документы и только потом нажмите ENTER.",
            "Скрипт закроет редактор, применит RTD-настройки и заново откроет тестовую таблицу.",
        ],
        bullets,
    )
    add_picture(doc, images["warning"], "Рисунок 4. Предупреждение показывается только при найденных процессах Р7.")
    add_callout(doc, "Закрытие требуется потому, что нативный RTD-модуль читает настройки при запуске редактора.", "info")

    page_break(doc)
    add_heading(doc, "Дождитесь результата проверки", 1)
    add_body(doc, "Сначала окно запуска проверяет порт, процесс Node.js и HTTP-ответ /health. Затем оно открывает таблицу и до двух минут ждёт настоящее gRPC-подключение нативного модуля Р7 и регистрацию формул.")
    add_picture(doc, images["success"], "Рисунок 5. Успех подтверждается только после подключения Р7.")
    add_heading(doc, "Что должно быть написано", 2)
    add_list(
        doc,
        [
            "«Сервис запущен и отвечает» — запустился Node.js.",
            "«Р7 подключился по gRPC: ... зарегистрировано переменных ...» — редактор связался с сервисом.",
            "«Р7 подключился к RTD-сервису и зарегистрировал формулы» — тест соединения пройден.",
        ],
        bullets,
    )
    add_callout(doc, "Открытая таблица сама по себе ещё не означает успех. Главный признак — строка о gRPC-подключении Р7 и зарегистрированных переменных.", "warn")

    page_break(doc)
    add_heading(doc, "Шаг 3. Проверьте данные в таблице", 1)
    add_body(doc, "После запуска Node.js скрипт открывает файл r7-rtd-test-1000x100.xlsx в Р7 и продолжает проверять соединение.")
    add_picture(doc, images["sheet"], "Рисунок 6. Первый лист содержит 500 активных тестовых формул.")
    add_list(
        doc,
        [
            "Красная строка вверху напоминает о времени ожидания.",
            "При открытии активны 500 формул: 50 строк × 10 столбцов.",
            "Первые данные могут появиться примерно через 2 минуты.",
            "После подключения числа обновляются каждые 2 секунды.",
            "Остальную сетку расширяйте протягиванием небольшими блоками после успешного теста.",
            "Не закрывайте терминал, пока проверяете таблицу.",
        ],
        bullets,
    )
    add_callout(doc, "Пустые ячейки в первые секунды не означают ошибку. Дождитесь примерно двух минут.", "info")

    page_break(doc)
    add_heading(doc, "Как закончить проверку", 1)
    add_list(
        doc,
        [
            "Вернитесь в окно терминала, из которого запускался тест.",
            "Нажмите ENTER.",
            "Дождитесь строки «Тестовый сервис остановлен».",
            "После этого окно терминала можно закрыть.",
        ],
        ordered,
    )
    add_heading(doc, "Где лежат логи", 2)
    add_body(doc, "При каждом запуске рядом с пакетом создаётся папка logs. В ней остаются основной журнал и отдельные файлы вывода и ошибок сервиса и редактора.")
    add_picture(doc, images["logs"], "Рисунок 7. Файлы, которые нужны для диагностики.")
    add_callout(doc, "Если тест не прошёл, не переписывайте ошибку вручную. Отправьте разработчику всю папку logs.", "warn")

    page_break(doc)
    add_heading(doc, "Если не получилось", 1)
    add_table(
        doc,
        ["Что видно", "Что сделать"],
        [
            ["«Порт 8765 уже занят»", "Закройте старое окно теста. Если не помогло, перезагрузите компьютер и запустите пакет снова."],
            ["«Нет права на запуск Node.js»", "В терминале выполните: chmod +x service/runtime/node, затем снова запустите RUN_R7_RTD_TEST.sh."],
            ["Таблица не открылась", "Откройте r7-rtd-test-1000x100.xlsx вручную в Р7, не закрывая терминал."],
            ["«R7RTDServer аварийно завершился»", "Нативный модуль Р7 не выдержал число формул. Используйте новую книгу с 500 активными ячейками и расширяйте диапазон постепенно. Отправьте разработчику папку logs."],
            ["«Редактор Р7 ни разу не открыл gRPC-соединение»", "Node.js исправен, но внешний RTD-клиент Р7 не дошёл до сервиса. Проверьте в диагностике фактически прочитанный R7RTD_settings.json и параметры процесса R7RTDServer. Отправьте разработчику папку logs."],
            ["«gRPC-соединение установлено, но переменные не зарегистрированы»", "Редактор связался с сервисом, но не передал формулы. Передайте разработчику папку logs и версию Р7."],
            ["Сервис завершился сразу", "Откройте самый новый service-*.err.log и передайте его разработчику вместе с run-*.log."],
        ],
        [2880, 6480],
    )
    add_heading(doc, "Что пакет меняет", 2)
    add_body(doc, "Скрипт создаёт или обновляет пользовательский файл R7RTD_settings.json и сохраняет резервную копию существующего файла. Системные папки и настройки других пользователей не изменяются.")
    add_callout(doc, "Для обращения в поддержку приложите: снимок таблицы, всю папку logs, название и версию Linux, а также точную версию Р7-Офис.", "success")
    output.parent.mkdir(parents=True, exist_ok=True)
    doc.save(output)


def build_developer_guide(output: Path, images: dict[str, Path]) -> None:
    doc = Document()
    ordered, bullets = configure_document(doc, "Р7 RTD gRPC | Руководство разработчика | Linux x86_64")
    add_title(
        doc,
        "Техническая документация",
        "Тестовый RTD gRPC-сервис для Linux",
        "Архитектура, протокол, конфигурация, диагностика и воспроизводимая сборка.",
    )
    add_callout(doc, "Назначение пакета: проверить интеграцию нативного RTD/ДРВ-модуля Р7 с внешним gRPC h2c-сервисом на Linux x86_64.", "info")
    add_heading(doc, "Границы решения", 1)
    add_list(
        doc,
        [
            "Пакет поставляет тестовый Node.js-сервис, сценарий настройки, диагностический запуск и XLSX-сетку 1000 × 100 с 500 стартовыми формулами.",
            "Пакет не устанавливает и не модифицирует нативный модуль RTD/ДРВ внутри Р7.",
            "Работа значений зависит от наличия RTD/ДРВ в конкретной Linux-сборке редактора.",
            "Во время пользовательского запуска интернет, npm, sudo и права администратора не используются.",
        ],
        bullets,
    )
    add_heading(doc, "Версии", 2)
    add_table(
        doc,
        ["Компонент", "Версия / параметр"],
        [
            ["Платформа", "Linux x86_64"],
            ["Встроенный Node.js", "v24.14.0, официальный бинарный выпуск Linux x64"],
            ["Внешний транспорт Р7", "gRPC поверх HTTP/2 без TLS (h2c)"],
            ["Тестовый WebSocket", "ws 8.21.0, сохранён для автономной проверки"],
            ["Интервал генерации", "2000 мс"],
            ["Лимит переменных", "100 000 на gRPC-сессию"],
        ],
        [2700, 6660],
    )

    add_heading(doc, "Архитектура", 1)
    add_picture(doc, images["architecture"], "Рисунок 1. Поток регистрации формул и получения обновлений.", width=6.35)
    add_body(doc, "JS-часть редактора получает адрес локального прокси из execRtd(ReadParams). Нативный модуль Р7 поднимает WebSocket-прокси на listenHost/listenPort, а к RTDserverHost/RTDserverPort подключается как gRPC-клиент по h2c.")
    add_table(
        doc,
        ["Узел", "Адрес", "Роль"],
        [
            ["Тестовый сервис", "h2c://127.0.0.1:8765", "Принимает двунаправленный gRPC-поток EventService/UniExchange."],
            ["Локальный прокси Р7", "ws://127.0.0.1:8766", "Точка подключения JS редактора; создаётся нативным модулем."],
            ["Проверка готовности", "http://127.0.0.1:8765/health", "Подтверждает запуск только Node.js-сервиса."],
            ["Состояние интеграции", "http://127.0.0.1:8765/status", "Показывает gRPC-соединения, protobuf-запросы и число переменных."],
        ],
        [2200, 2600, 4560],
    )
    add_callout(doc, "Порты 8765 и 8766 намеренно различаются: сервис и локальный прокси не должны пытаться слушать один адрес.", "warn")

    page_break(doc)
    add_heading(doc, "Структура передаваемого пакета", 1)
    add_picture(doc, images["folder"], "Рисунок 2. Корень пакета рассчитан на запуск обычным пользователем.")
    add_code(
        doc,
        "RUN_R7_RTD_TEST.sh\nr7-rtd-test-1000x100.xlsx\nREADME_START.docx\nservice/\n  runtime/node\n  src/server.js\n  src/r7-grpc-protocol.js\n  src/events.proto\n  scripts/\n  node_modules/ws/\ndocs/\nsource-code/",
    )
    add_body(doc, "В корне находятся только один исполняемый сценарий, тестовая таблица, стартовая инструкция и три служебные папки. Это снижает вероятность ошибочного запуска внутреннего скрипта.")
    add_heading(doc, "Исходный код", 2)
    add_body(doc, "Папка source-code содержит сервер, Linux-сценарии, генераторы тестовых данных, конфигурацию и воспроизводимые сценарии сборки. Встроенный бинарный Node.js в неё не дублируется.")

    page_break(doc)
    add_heading(doc, "Последовательность запуска", 1)
    add_list(
        doc,
        [
            "Определить корень пакета и создать папку logs.",
            "Проверить архитектуру x86_64 и исполняемость service/runtime/node.",
            "Проверить, что 127.0.0.1:8765 свободен.",
            "Найти процессы Р7 только текущего пользователя. Запрашивать подтверждение лишь при наличии процессов.",
            "Обновить пользовательский R7RTD_settings.json и создать резервную копию.",
            "Запустить сервис фоновым процессом с раздельными stdout/stderr-логами.",
            "До 20 секунд опрашивать HTTP /health и контролировать, что PID ещё жив.",
            "Открыть XLSX через найденный редактор или xdg-open.",
            "Через 5 секунд повторно найти файлы настроек, созданные самим Р7; при необходимости один раз перезапустить редактор.",
            "До 120 секунд опрашивать /status. Успехом считать gRPC-соединение и хотя бы одну зарегистрированную переменную.",
            "При отсутствии подключения собрать сведения об ОС, пакете Р7, процессах, TCP-соединениях, настройках, RTD-файлах и признаках аварии нативного прокси.",
            "По ENTER завершить сервис сигналом TERM и дождаться выхода.",
        ],
        ordered,
    )
    add_picture(doc, images["success"], "Рисунок 3. Диагностический вывод успешного запуска.")
    add_heading(doc, "Режим автоматической проверки", 2)
    add_code(doc, "R7_RTD_NO_EDITOR=1 R7_RTD_AUTO_STOP=1 bash RUN_R7_RTD_TEST.sh")
    add_body(doc, "В этом режиме сценарий не закрывает и не открывает Р7, но выполняет конфигурирование, запуск Node.js, проверку /health и корректную остановку. Подключение редактора в этом режиме намеренно не проверяется.")
    add_heading(doc, "Конфигурация Р7 в Linux", 1)
    add_body(doc, "Сценарий service/scripts/configure-r7-rtd-linux.js рекурсивно ищет R7RTD_settings.json в ~/.R7, XDG_CONFIG_HOME и XDG_DATA_HOME, а также проверяет известные пути. Путь ~/.R7/editor/R7RTD_settings.json создаётся обязательно: именно его читает подтверждённая сборка Р7 2026.3.1-3086. Обнаруженные XDG-варианты также обновляются. Если ни одного файла настроек нет, создаются все известные пользовательские варианты:")
    add_code(doc, "~/.R7/editor/R7RTD_settings.json\n~/.config/R7/editor/R7RTD_settings.json\n~/.config/r7-office/desktopeditors/R7RTD_settings.json\n~/.local/share/r7-office/editors/data/R7RTD_settings.json\n~/.local/share/r7-office/desktopeditors/data/R7RTD_settings.json")
    add_table(
        doc,
        ["Поле", "Значение", "Назначение"],
        [
            ["RTDserverHost", "127.0.0.1", "Хост внешнего тестового сервиса."],
            ["RTDserverPort", "8765", "Порт внешнего тестового сервиса."],
            ["ReadTime_ms", "2000", "Интервал опроса нативной части."],
            ["listenHost", "127.0.0.1", "Хост локального прокси Р7."],
            ["listenPort", "8766", "Порт локального прокси Р7."],
            ["logLevel", "info", "Уровень журналирования нативного модуля."],
            ["useJSONtoRTD", "true", "Флаг Linux-режима модуля; внешний канал при этом фактически использует gRPC h2c."],
        ],
        [2100, 1800, 5460],
    )
    add_heading(doc, "Переопределение для тестов", 2)
    add_code(
        doc,
        "R7_RTD_SETTINGS_FILE=/tmp/R7RTD_settings.json\nR7_RTD_SERVER_PORT=8765\nR7_RTD_LISTEN_PORT=8766\nR7_RTD_READ_TIME_MS=2000",
    )
    add_callout(doc, "Существующий JSON сначала копируется рядом с суффиксом .bak-linux-ГГГГММДДЧЧММСС.", "success")

    add_heading(doc, "Внешний gRPC h2c-протокол", 1)
    add_body(doc, "Фактический контракт извлечён из нативного Linux-модуля R7RTDServer сборки 2026.2.2 и подтверждён трафиком сборки Р7 2026.3.1-3086. Клиент открывает двунаправленный поток POST /EventService/UniExchange с content-type application/grpc поверх HTTP/2 без TLS.")
    add_code(doc, "service EventService {\n  rpc UniExchange(stream Request) returns (stream Response);\n}")
    add_heading(doc, "Регистрация и удаление", 2)
    add_body(doc, "Request.add_remove_variable содержит cmd, progID, 64-битный hash_summ и повторяемое поле data. Код cmd=1 регистрирует переменную, cmd=2 удаляет её. Сервис отвечает Response.new_data_result с теми же идентификаторами и err_code=0.")
    add_table(
        doc,
        ["Поле", "Тип", "Назначение"],
        [
            ["progID", "string", "Первый аргумент формулы, например r7.test.random."],
            ["hash_summ", "uint64", "Хеш нативного прокси; в JavaScript хранится как BigInt без потери точности."],
            ["data", "repeated string", "Параметры формулы, например объект0001 и парам001."],
            ["err_code", "uint32", "0 при успешной регистрации или удалении."],
        ],
        [2200, 1800, 5360],
    )
    add_heading(doc, "Передача нового значения", 2)
    add_body(doc, "Сразу после успешной регистрации и затем каждые updateMs миллисекунд сервис отправляет Response.new_value. Вложенный EventResponse содержит тот же hash_summ, строковое числовое значение event_data и timestamp.")
    add_code(doc, "Response.new_value {\n  hash_summ: 18446744073709551000\n  event_data: \"0.428170351\"\n  timestamp: \"1788285600.000000\"\n}")
    add_heading(doc, "Состояние и ручной запрос", 2)
    add_body(doc, "Request.get_state получает Response.resp_state с error=0. Request.get_new_data заставляет сервис немедленно отправить текущий EventResponse для каждой активной переменной. Полный исходный контракт лежит в src/events.proto, ручной кодек — в src/r7-grpc-protocol.js.")
    add_callout(doc, "JSON-команды addVariables/getNewValues относятся к локальному WebSocket между JS редактора и нативным прокси на порту 8766. Внешний сервис на 8765 не получает этот JSON: на Linux он получает gRPC/protobuf.", "warn")
    add_heading(doc, "Тестовый WebSocket", 2)
    add_body(doc, "На том же публичном порту сохранён HTTP/1.1 WebSocket для автономного probe.js и совместимости с ранними тестами. Входящий TCP классифицируется по HTTP/2-preface и передаётся внутреннему h2c- или HTTP/1.1-серверу. Успех Linux-интеграции определяется только по gRPC-счётчикам.")
    add_heading(doc, "HTTP-диагностика /status", 2)
    add_body(doc, "Лаунчер опрашивает /status и считает подключение доказанным, когда grpcConnectionsTotal и grpcAddedVariablesTotal больше нуля.")
    add_code(doc, '{"http2ConnectionsTotal":1,"grpcConnectionsTotal":1,"grpcAddedVariablesTotal":500,"activeGrpcConnections":1,"grpcTrackedVariables":500,"grpcValuesSentTotal":1000}')
    add_body(doc, "Коды wait-for-r7-client.js: 0 — успех; 20 — нет gRPC/WebSocket; 21 — соединение есть, но переменные не зарегистрированы; 22 — недоступен /status.")

    add_heading(doc, "Генерация и масштабирование", 1)
    add_body(doc, "Каждые updateMs миллисекунд сервис присваивает новое случайное числовое значение всем зарегистрированным переменным и помечает их изменившимися.")
    add_table(
        doc,
        ["Параметр", "По умолчанию", "Настройка"],
        [
            ["host", "127.0.0.1", "config.rtd.json или --host"],
            ["port", "8765", "config.rtd.json или --port"],
            ["updateMs", "2000", "config.rtd.json или --interval-ms"],
            ["maxVariables", "100000", "config.rtd.json или --max-variables"],
            ["logLevel", "debug", "config.rtd.json или --log-level"],
        ],
        [2500, 2100, 4760],
    )
    add_heading(doc, "Сетка 1000 × 100", 2)
    add_body(doc, "В XLSX заполнены все 1000 идентификаторов строк и 100 заголовков параметров, но формулы находятся только в B3:K52. Относительные и абсолютные ссылки позволяют расширять блок протягиванием:")
    add_code(doc, '=RTD("r7.test.random",,$A3,B$2)\nA3 = объект0001\nB2 = парам001')
    add_body(doc, "Нативный модуль может передать регистрации последовательно. Сервис подтверждает каждую VariableControlRequest отдельно и отправляет EventResponse отдельно для каждого 64-битного hash_summ; поэтому параметры разных ячеек не смешиваются.")
    add_callout(doc, "На Р7 2026.3.1-3086 зафиксирована авария R7RTDServer с сообщением corrupted double-linked list примерно на 2247-й формуле. Поэтому пакет начинает с 500 формул; предел 100 000 относится только к Node.js-сервису, а не к устойчивости нативного модуля.", "warn")

    page_break(doc)
    add_heading(doc, "Диагностика и журналы", 1)
    add_picture(doc, images["logs"], "Рисунок 4. Пять журналов одного запуска.")
    add_table(
        doc,
        ["Файл", "Содержимое"],
        [
            ["run-*.log", "Шаги лаунчера, проверка /health и /status, итоговая диагностика ОС, Р7, портов, настроек и RTD-файлов."],
            ["service-*.out.log", "Стандартный вывод Node.js: запуск, подключения, команды и штатные события."],
            ["service-*.err.log", "Ошибки Node.js и необработанные диагностические сообщения."],
            ["editor-*.out.log", "Стандартный вывод процесса запуска редактора Р7."],
            ["editor-*.err.log", "Ошибки процесса запуска редактора Р7."],
        ],
        [3000, 6360],
    )
    add_heading(doc, "Минимальная диагностика", 2)
    add_list(
        doc,
        [
            "Проверить, что /health отвечает JSON с ok=true.",
            "Проверить /status: grpcConnectionsTotal и grpcAddedVariablesTotal должны быть больше нуля.",
            "Проверить наличие строк «Подключен внешний gRPC-клиент Р7» и «Через gRPC зарегистрировано переменных» в service-*.out.log.",
            "Проверить http2ConnectionsTotal: он отличает отсутствие TCP от отсутствия ожидаемого h2c-подключения.",
            "Найти в editor-*.out.log строку Read config file и сопоставить фактически прочитанный R7RTD_settings.json с параметрами процесса R7RTDServer.",
            "Найти в editor-*.err.log признаки corrupted double-linked list, double free, malloc(), Segmentation fault или Aborted.",
            "Проверить наличие нативного RTD/ДРВ-модуля в целевой Linux-сборке Р7.",
            "Зафиксировать время от открытия XLSX до первой регистрации gRPC и первого EventResponse.",
        ],
        bullets,
    )

    add_heading(doc, "Воспроизводимая сборка пакета", 1)
    add_body(doc, "Сборка выполняется на машине разработчика. Пользователь Linux получает уже готовый автономный ZIP.")
    add_list(
        doc,
        [
            "Скачать официальный архив node-v24.14.0-linux-x64.tar.xz и файл SHASUMS256.txt.",
            "Проверить SHA-256 архива Node.js.",
            "Собрать русские DOCX и изображения скриптом build-linux-docs.py.",
            "Запустить build-linux-package.ps1 с путём к проверенному архиву Node.js.",
            "Проверить режимы 0755 у .sh и service/runtime/node внутри ZIP.",
            "Распаковать пакет в Linux/WSL и выполнить автоматическую проверку без редактора.",
            "Зафиксировать MD5 и SHA-256 итогового ZIP перед публикацией.",
        ],
        ordered,
    )
    add_code(
        doc,
        "powershell -ExecutionPolicy Bypass -File scripts/build-linux-package.ps1 `\n  -NodeArchivePath node-v24.14.0-linux-x64.tar.xz `\n  -PythonPath python `\n  -VersionDate 2026-09-01-r4",
    )
    add_heading(doc, "Сторонние компоненты", 2)
    add_body(doc, "Оригинальная лицензия Node.js включается как service/runtime/LICENSE-node.txt. Лицензия ws находится в service/node_modules/ws/LICENSE. Русское пояснение расположено в docs/THIRD_PARTY_LICENSES_RU.txt.")
    add_callout(doc, "При обновлении Node.js или ws повторно проверьте контрольные суммы, лицензии, минимальную версию glibc и запуск на целевых дистрибутивах.", "warn")

    page_break(doc)
    add_heading(doc, "Рекомендации для встраивания", 1)
    add_list(
        doc,
        [
            "Вынести генератор значений за интерфейс поставщика данных, сохранив транспорт и управление сессией.",
            "Использовать приложенный events.proto и расширять контрактные тесты записанными protobuf-сообщениями реального Р7.",
            "Разделить идентификатор инструмента, имя параметра и тип значения; валидировать их до регистрации.",
            "Добавить контролируемую обратную нагрузку и метрики: число gRPC-потоков, переменных, размер сообщений и задержку EventResponse.",
            "Не открывать внешний интерфейс на 0.0.0.0 без аутентификации, TLS и явной модели угроз.",
            "Для промышленного сервиса реализовать структурированные логи без чувствительных значений формул.",
            "Согласовать жизненный цикл с нативным прокси Р7: повторное подключение, закрытие, восстановление сессии и обновление конфигурации.",
        ],
        bullets,
    )
    add_heading(doc, "Известные ограничения тестового стенда", 2)
    add_table(
        doc,
        ["Ограничение", "Следствие"],
        [
            ["Нет постоянного хранения", "После перезапуска все hash и значения создаются заново."],
            ["Нет аутентификации", "Сервис предназначен только для loopback-теста на одном компьютере."],
            ["Случайные числа", "Нельзя проверять бизнес-корректность источника; проверяется транспорт и обновление ячеек."],
            ["Отдельное событие на переменную", "За один период формируется по одному EventResponse для каждого активного hash_summ."],
            ["Предел нативного прокси", "В сборке Р7 2026.3.1-3086 массовая регистрация привела к повреждению памяти примерно на 2247-й формуле; стартовый блок ограничен 500 формулами."],
            ["Зависимость от RTD-модуля Р7", "Без нативной поддержки Linux таблица откроется, но значения не появятся."],
        ],
        [3300, 6060],
    )
    add_callout(doc, "Перед передачей внешнему разработчику приложите ZIP, это руководство, контрольные суммы и пример логов успешного запуска на целевой Linux-сборке Р7.", "success")
    output.parent.mkdir(parents=True, exist_ok=True)
    doc.save(output)


def main() -> None:
    parser = argparse.ArgumentParser(description="Сборка русских DOCX для Linux-пакета Р7 RTD")
    parser.add_argument("--delivery", type=Path, required=True, help="Папка delivery")
    parser.add_argument("--images", type=Path, required=True, help="Папка для изображений")
    args = parser.parse_args()
    delivery = args.delivery.resolve()
    images = build_images(args.images.resolve())
    build_user_guide(delivery / "R7_RTD_WebSocket_Test_User_Guide_Linux.docx", images)
    build_developer_guide(delivery / "R7_RTD_WebSocket_Developer_Guide_Linux.docx", images)
    print("Созданы русские руководства Linux:")
    print(delivery / "R7_RTD_WebSocket_Test_User_Guide_Linux.docx")
    print(delivery / "R7_RTD_WebSocket_Developer_Guide_Linux.docx")


if __name__ == "__main__":
    main()
