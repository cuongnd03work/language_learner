# KoriFlow Design System

Tài liệu quy chuẩn giao diện và trải nghiệm người dùng cho **KoriFlow** (ứng dụng học tiếng Hàn local), tổng hợp từ ngôn ngữ thiết kế sản phẩm của **Quizlet** và **Knowt**.

---

## 1. Nguyên tắc cốt lõi & Những thứ cần tránh ("Anti-AI-Slop")

### Nguyên tắc
1. **Tập trung vào việc học:** Giao diện tĩnh lặng, độ tương phản rõ ràng, khoảng thở hợp lý để chữ Hangul nổi bật và dễ đọc lâu không mỏi mắt.
2. **Hình khối mang ngữ nghĩa (Semantic Shape):** Không bo tròn theo cảm tính hay theo số dòng chữ — phân biệt rạch ròi giữa *nút hành động* (Pill) và *không gian học / khung nội dung* (Rounded Rectangle).
3. **Phân cấp bằng bề mặt & typography:** Ưu tiên chênh lệch màu nền nhẹ (`canvas` → `surface2` → `surface`) và độ đậm chữ thay vì viền phát sáng hay bóng đổ nặng.
4. **Nhất quán Light & Dark:** Mọi component dùng semantic token (CSS variables), tuyệt đối không hardcode mã màu riêng lẻ.

### Tránh tuyệt đối
- ❌ Nền đen kịt kiểu cyberpunk kết hợp màu nhấn xanh neon phát sáng.
- ❌ Đóng khung vuông có màu nền cho logo kèm dòng subtitle dài trên thanh top bar.
- ❌ Đường gạch ngang cứng cắt đôi top bar và nội dung khi không cần thiết.
- ❌ Lạm dụng badge trang trí thừa (`NEW ✨`, `STARTER`, icon đặt trong ô vuông màu sặc sỡ trên mọi card).
- ❌ Trộn lẫn `rounded-full` và `rounded-xl` cho cùng một loại nút trên cùng một hàng.
- ❌ Dùng icon ngôi sao lấp lánh (`Sparkles`) cho tiêu đề/nhãn chức năng hay câu hỏi.
- ❌ Xếp nhiều hộp tag metadata có viền liền nhau (*tag soup*) — gom thành 1 dòng chữ ngăn bằng dấu `·`.
- ❌ Dùng `<input type="range">` mặc định của trình duyệt cho trình phát audio — dùng thanh tua custom mảnh đồng bộ design token.

---

## 2. Hệ thống màu (Color Tokens)

Đồng bộ với [`frontend/src/index.css`](../frontend/src/index.css) và [`frontend/tailwind.config.js`](../frontend/tailwind.config.js). **Dark Midnight là mặc định**.

| Token Tailwind | CSS Variable | Dark Midnight (Mặc định) | Light Mode | Vai trò |
| --- | --- | --- | --- | --- |
| `bg-canvas` | `--bg-canvas` | `#0a092d` | `#f6f7fb` | Nền toàn trang, sidebar |
| `bg-surface` | `--bg-surface` | `#2e3856` | `#ffffff` | Card, flashcard, modal, dropdown |
| `bg-surface2` | `--bg-surface2` | `#1a1d42` | `#edeff4` | Bề mặt phụ, ô input, hover state |
| `border-line` | `--border-line` | `#3d4769` | `#d9dde8` | Viền mảnh phân tách |
| `text-ink` | `--text-ink` | `#f6f7fb` | `#282e3e` | Chữ chính, tiêu đề, Hangul |
| `text-muted` | `--text-muted` | `#a6b0d0` | `#586380` | Nhãn phụ, romanization, metadata |
| `bg-brand` / `text-brand` | `--accent-brand` | `#4255ff` | `#4255ff` | CTA chính, trạng thái active |
| `bg-brand-hover` | `--accent-brand-hover` | `#5c6cff` | `#3345eb` | Hover của CTA chính |
| `bg-brand-soft` | `--accent-brand-soft` | `rgba(66, 85, 255, 0.22)` | `rgba(66, 85, 255, 0.11)` | Nền chip active, highlight từ vựng |
| `text-star` | `--accent-star` | `#ffcd1f` | `#eab308` | Biểu tượng đánh sao (`★`), điểm nhấn nhẹ |
| `bg-ok` / `text-ok` | `--accent-ok` | `#23b26d` | `#18a562` | Đúng, Mastered, Know |
| `bg-ok-soft` | `--accent-ok-soft` | `rgba(35, 178, 109, 0.18)` | `rgba(24, 165, 98, 0.13)` | Nền phản hồi đúng / pill `Know` |
| `bg-bad` / `text-bad` | `--accent-bad` | `#ff725b` | `#e6543e` | Sai, Still learning, hành động xóa |
| `bg-bad-soft` | `--accent-bad-soft` | `rgba(255, 114, 91, 0.18)` | `rgba(230, 84, 62, 0.12)` | Nền phản hồi sai / pill `Still learning` |

> **Lưu ý tương phản trên Dark Mode:** Với chữ màu chàm đặt trên nền `bg-brand-soft` (như badge `FAMILIAR` hoặc từ vựng highlight trong script Podcast), dùng `text-indigo-600 dark:text-indigo-300` thay vì `text-brand` để dễ đọc hơn trên nền `#2e3856`.

---

## 3. Quy tắc hình khối: Pill (`rounded-full`) vs Chữ nhật bo góc (`rounded-lg` / `rounded-xl`)

Đây là quy tắc quan trọng nhất để giao diện nhìn có chủ đích giống Quizlet. Quyết định bo góc dựa vào **vai trò ngữ nghĩa (Semantic Role)**, **không** dựa vào việc text có 1 dòng hay nhiều dòng.

### Bảng quyết định nhanh

| Loại thành phần | Hình khối | Class Tailwind | Ví dụ cụ thể trong KoriFlow |
| --- | --- | --- | --- |
| **Nút hành động (Action / CTA)** — bấm để thực thi 1 việc | **Pill** | `rounded-full` | `Generate`, `Cancel`, `New Set`, `Import`, `Practise with questions`, `Restart Flashcards`, `Play Audio`, `Slow 0.75x`, `Download WAV`, `Continue` |
| **Filter Chip / Tab lọc dạng viên thuốc** | **Pill** | `rounded-full` | `All`, `Starred`, `Still learning`, `Mastered`, `Not studied`; tab lọc Library (`Flashcards`, `Folders`, `Podcasts`); `Recent Files` |
| **Status / Metric Pill** — hiển thị chỉ số | **Pill** | `rounded-full` | `Know 55`, `Still learning 0`, `Terms remaining 0`, badge trạng thái tròn nhỏ |
| **Nút chỉ có icon (Icon-only button)** | **Tròn hẳn** | `rounded-full` | `+` tạo nhanh trên top bar, `‹` / `›` chuyển thẻ, `Play/Pause`, `Save/Bookmark`, `•••`, nút đổi Light/Dark |
| **Dropdown gọn kiểu tag** | **Pill** | `rounded-full` | Dropdown chọn trong modal `Generate a podcast`, bộ chọn tốc độ gọn |
| **Mode / Navigation Tile** — bấm để đi vào *một phòng học / không gian con* | **Chữ nhật bo góc** | `rounded-xl` (12px) | Hàng nút chế độ trên Set Detail: `Flashcards`, `Learn`, `Listening Quiz`, `Podcast Studio` (dù chỉ 1 dòng chữ!) |
| **Mục Sidebar (Sidebar Item)** | **Chữ nhật bo góc** | `rounded-lg` (8px) | `Home`, `Flashcards`, `Folders`, `Podcasts`, các folder đã ghim |
| **Ô tìm kiếm & Ô nhập liệu (Search / Input / Textarea)** | **Chữ nhật bo góc** | `rounded-lg` hoặc `rounded-xl` | Thanh search toàn cục, ô gõ đáp án Learn, ô thêm từ, ô Bulk Paste |
| **Đáp án trắc nghiệm (Quiz Options)** | **Chữ nhật bo góc** | `rounded-xl` (12px) | 4 ô lựa chọn trong Learn Mode & Listening Quiz |
| **Row danh sách & Thẻ nội dung nhỏ** | **Chữ nhật bo góc** | `rounded-xl` (12px) | Dòng bộ thẻ ở Library, dòng từ vựng ở Set Detail, thẻ Recent |
| **Bề mặt lớn (Major Surface)** | **Chữ nhật bo rộng** | `rounded-2xl` (16px) | Flashcard chính, Mini-Flashcard, Modal, Banner tạo bộ từ, khung Interactive Script |

### Vì sao `Flashcards / Learn / Listening / Podcast` là `rounded-xl` chứ không phải `rounded-full`?
- Vì chúng **đại diện cho không gian học con**, đứng thẳng hàng theo lưới với khối Flashcard lớn bên dưới (`rounded-2xl`).
- Dùng `rounded-xl` tạo cảm giác vững chãi và tách biệt thị giác tức thì với hàng **nút hành động** (`rounded-full`) phía trên/dưới.
- **Quy tắc ghi nhớ một câu:**
  > *Làm hành động / lọc / báo số / icon tròn* → **`rounded-full`**.  
  > *Chuyển phòng học / Sidebar / Ô nhập / Card & Khung chứa* → **`rounded-lg` / `rounded-xl` / `rounded-2xl`**.

---

## 4. Kiến trúc App Shell & Điều hướng

### A. Top Bar (Tối giản, không nặng nề)
Chiều cao `h-14` (56px) hoặc `h-16` (64px), nền trùng `bg-canvas` (không gạch ngang đậm ngăn cách nếu đã có khoảng thở sạch):
- **Bên trái:** nút thu gọn sidebar `≡` (`rounded-full` hover) + **monogram chữ `K`** tinh tế (không đóng hộp màu xanh chói, không dòng subtitle).
- **Ở giữa:** thanh **Search toàn cục** (`rounded-lg`, nền `bg-surface2`, placeholder `Search sets, folders, terms...`).
- **Bên phải:**
  - Nút **`+` tròn** (`rounded-full bg-brand text-white`) mở menu tạo nhanh: *New Study Set*, *Import (.apkg / Paste)*, *New Folder*.
  - Nút đổi **Dark / Light** (`rounded-full`).
  - Pill trạng thái provider siêu gọn (chỉ báo chấm xanh nhỏ + tooltip/popover khi bấm để xem `TTS` / `LLM` / xóa cache).

### B. Left Sidebar (Rộng `w-60`, thu gọn được bằng `≡`)
Chia thành **3 nhóm rõ ràng**, ngăn bằng đường kẻ mảnh `border-t border-line/60`:
1. **Chính:**
   - `Home` — trang tổng quan (`Your Recents` + lối tắt tiếp tục học).
2. **Your library:**
   - `Flashcards` — toàn bộ bộ thẻ dạng danh sách gọn.
   - `Folders` — quản lý thư mục gom nhóm các bộ thẻ (đặc biệt là các phần Anki `.apkg` đã split).
   - `Podcasts` — tập hợp các tập podcast đã tạo từ mọi bộ từ.
3. **Pinned:**
   - Danh sách các folder được người dùng ghim (ví dụ: `Hi KOR 1B`, `TOPIK 5720`).
   - Nút `+ New folder` ở cuối.

### C. Focus Mode Header (Khi vào phòng học)
Áp dụng cho `Flashcards`, `Learn`, `Listening Quiz` — **ẩn Top Bar và Left Sidebar** để tránh xao nhãng:
- **Trái:** Icon + tên chế độ (`Flashcards`, `Learn · Round 1`, `Listening Quiz`).
- **Giữa:** Tiến độ ngắn gọn (`3 / 20` + tên bộ nhỏ ở dưới).
- **Phải:** Nút `Options` (`rounded-full` hoặc `rounded-lg`) + nút `×` (`rounded-full`) để thoát về Set Detail.
- **Ngay dưới header:** thanh tiến độ mỏng (`h-1` hoặc `h-1.5`).

---

## 5. Mẫu bố cục từng trang (Layout Patterns)

### Home
- Khối **Your Recents:** tab pill (`Recent Sets`, `Recent Folders`, `Recent Podcasts`) + lưới thẻ nhỏ (`rounded-xl`) hiển thị tên bộ, % tiến độ, thời gian học gần nhất.
- Lối tắt nhanh (tiếp tục bộ học dở, import `.apkg`, mở Podcast Studio).

### Your Library → Flashcards
- Hàng tab pill lọc nhanh (`Flashcards`, `Folders`, `Podcasts`).
- Thanh banner tạo nhanh (`rounded-2xl`, nền `bg-surface2`): icon + `"Create a new flashcard set"` + nút `Create` (`rounded-full bg-brand`).
- Hàng công cụ: bộ lọc/sắp xếp bên trái + ô search (`rounded-lg`) bên phải.
- **Danh sách dạng dòng gọn (List Rows)** thay vì card quá to: mỗi dòng hiển thị icon nhỏ, tiêu đề đậm, dòng phụ `N terms · folder · updated`, và menu `•••` (di chuyển vào folder, ghim, đổi tên, xóa).

### Folders & Gom bộ Anki `.apkg`
- Quan hệ **nhiều-nhiều** (`folders` ↔ `folder_sets` ↔ `study_sets`). Xóa folder **không** tự xóa các bộ thẻ bên trong (trừ khi người dùng chọn xóa kèm).
- Khi import `.apkg` có chọn **Split into sets of 50 / 100**, mặc định gợi ý **tự tạo Folder cùng tên deck gốc** và gom toàn bộ `Part 1`, `Part 2`, ... vào bên trong.
- Nút **Pin** cho phép đưa folder ra mục `Pinned` ở sidebar.

### Set Detail
- Tiêu đề bộ từ + nút hành động phụ dạng icon tròn / pill (`Bulk Paste`, `Cache Audio`, `Add to folder`, `•••`).
- Hàng **Mode Navigation Tiles** (`rounded-xl`, `border-b-4` nhấn nhẹ): `Flashcards`, `Learn`, `Listening Quiz`, `Podcast Studio`.
- **Interactive Mini-Flashcard** (`rounded-2xl`) có lật, nghe audio, đánh sao `★`, mũi tên `‹ ›` (`rounded-full`), và nút mở toàn màn hình.
- Danh sách từ phía dưới: ô search (`rounded-lg`), filter chip (`rounded-full`), mỗi từ có âm thanh, đánh sao `★`, sửa inline, xóa.

### Flashcards Completion & Learn Checkpoint
- Dùng bố cục 2 cột giống Quizlet:
  - **Trái ("How you're doing"):** biểu đồ tròn % (`donut`) + 3 pill thống kê (`Know` xanh, `Still learning` cam/đỏ, `Terms remaining` xám — đều `rounded-full`).
  - **Phải ("Next steps"):** CTA chính (`rounded-full bg-brand`) + CTA phụ (`rounded-full border border-line`).

---

## 6. Typography & Motion

### Typography
- Font stack: `Inter`, `-apple-system`, `Apple SD Gothic Neo`, `Noto Sans KR`, `Malgun Gothic`, `sans-serif`.
- **Chữ Hangul cần lớn hơn chữ Latin một chút** để nhìn rõ nét 받침:
  - Thẻ Flashcard chính: `text-5xl font-bold` (`48px`).
  - Đề bài Learn / Listening reveal: `text-4xl font-bold` (`36px`).
  - Từ trong danh sách Set Detail: `text-lg font-bold` (`18px`).
- Mọi bộ đếm (`1 / 20`, `0:14`, `Know 55`, `%`) dùng `tabular-nums` để không bị giật ngang khi số thay đổi.

### Chuyển động (Motion)
- Giữ nhanh và gọn (`150ms–200ms` cho trượt/hover, `400ms–500ms` cho lật thẻ 3D).
- Không dùng animation lặp vô tận gây phân tâm (chỉ dùng sóng âm `animate-wave-*` khi **đang thực sự phát audio**).
- Tôn trọng phản hồi trực quan khi chấm đúng/sai (đổi viền/nền ngay lập tức + hỗ trợ phím tắt `Enter`, `Space`, `1–4`, `Ctrl+Z`).

---

## 7. Checklist trước khi merge UI mới

- [ ] Toàn bộ màu dùng semantic token (`bg-canvas`, `bg-surface`, `bg-surface2`, `border-line`, `text-ink`, `text-muted`, `bg-brand`, `text-ok`, `text-bad`, `text-star`).
- [ ] Kiểm tra đẹp và rõ chữ ở **cả Dark Midnight lẫn Light Mode**.
- [ ] Tuân thủ đúng **Pill (`rounded-full`) vs Chữ nhật bo góc (`rounded-lg`/`rounded-xl`/`rounded-2xl`)** theo Mục 3.
- [ ] Không có thanh header thừa, badge trang trí thừa, hay viền phát sáng neon.
- [ ] Các số đếm và đồng hồ dùng `tabular-nums`.
- [ ] Đủ trạng thái hover, focus, disabled và phím tắt chính cho luồng học nhanh.
