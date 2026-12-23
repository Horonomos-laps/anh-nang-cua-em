<?php
// Chữ trên giao diện. Thêm ngôn ngữ mới bằng cách thêm một khối cùng khóa.
defined('ABSPATH') || exit;

const THS_STRINGS = [
    'vi' => [
        '_name' => 'Tiếng Việt', 'all' => 'Tất cả', 'search' => 'Tìm truyện', 'write' => 'Gửi truyện', 'mine' => 'Truyện của tôi',
        'login' => 'Đăng nhập', 'logout' => 'Đăng xuất', 'interface' => 'Ngôn ngữ trang', 'filter' => 'Lọc theo ngôn ngữ của truyện',
        'intro' => 'Truyện do học sinh trường mình kể, bằng tiếng của các bạn.', 'empty' => 'Chưa có truyện nào ở đây.',
        'by' => 'Kể bởi %s', 'anonymous' => 'Ẩn danh', 'also' => 'Đọc bằng', 'translate' => 'Dịch truyện này',
        'title' => 'Tên truyện', 'language' => 'Truyện viết bằng', 'choose' => 'Chọn ngôn ngữ', 'pen' => 'Bút danh',
        'pen_help' => 'Tên này hiện công khai. Đừng dùng họ tên thật, lớp hay số điện thoại.', 'body' => 'Nội dung',
        'origin' => 'Truyện này từ đâu?', 'o_own' => 'Em tự viết', 'o_folk' => 'Truyện dân gian, em kể lại bằng lời của mình',
        'o_open' => 'Truyện của người khác, có giấy phép cho đăng lại', 'source' => 'Nguồn và giấy phép',
        'source_help' => 'Cần điền nếu là truyện của người khác. Thích một cuốn sách không có nghĩa là được chép lại.',
        'agree' => 'Truyện không có tên thật, địa chỉ hay ảnh của ai, và em đồng ý để trường đăng lên trang này.',
        'send' => 'Gửi cho thầy cô duyệt', 'sent' => 'Đã gửi. Thầy cô đọc xong truyện mới hiện trên trang.',
        'translating' => 'Bản dịch của: %s', 'none' => 'Bạn chưa gửi truyện nào.', 'edit' => 'Sửa', 'read' => 'Đọc',
        'withdraw' => 'Rút truyện', 'withdraw_ask' => 'Rút truyện này? Truyện sẽ không còn trên trang.', 'withdrawn' => 'Đã rút truyện.',
        's_pending' => 'Đang chờ duyệt', 's_draft' => 'Cần sửa', 's_publish' => 'Đã đăng', 'feedback' => 'Thầy cô nhắn',
        'e_title' => 'Truyện cần có tên, tối đa 150 ký tự.', 'e_language' => 'Hãy chọn ngôn ngữ của truyện.',
        'e_pen' => 'Hãy điền bút danh, tối đa 40 ký tự.', 'e_body' => 'Nội dung cần từ 20 đến 30.000 ký tự.',
        'e_origin' => 'Hãy chọn truyện này từ đâu.', 'e_source' => 'Hãy điền nguồn và giấy phép của truyện.',
        'e_agree' => 'Cần đánh dấu đồng ý trước khi gửi.', 'e_limit' => 'Bạn đang có 5 truyện chờ duyệt. Đợi thầy cô đọc bớt rồi gửi tiếp.',
        'e_same' => 'Bản dịch phải khác ngôn ngữ với bản gốc.', 'e_expired' => 'Trang mở quá lâu nên chưa gửi được. Hãy bấm gửi lại.',
        'missing' => 'Không tìm thấy trang này.', 'home' => 'Về trang truyện', 'skip' => 'Đến nội dung', 'newer' => 'Mới hơn', 'older' => 'Cũ hơn',
    ],
    'en' => [
        '_name' => 'English', 'all' => 'All', 'search' => 'Search stories', 'write' => 'Send a story', 'mine' => 'My stories',
        'login' => 'Log in', 'logout' => 'Log out', 'interface' => 'Site language', 'filter' => 'Filter by story language',
        'intro' => 'Stories told by students at our school, in their own languages.', 'empty' => 'No stories here yet.',
        'by' => 'Told by %s', 'anonymous' => 'Anonymous', 'also' => 'Read in', 'translate' => 'Translate this story',
        'title' => 'Story title', 'language' => 'Story language', 'choose' => 'Choose a language', 'pen' => 'Pen name',
        'pen_help' => 'Everyone can see this name. Do not use your real name, class or phone number.', 'body' => 'Story',
        'origin' => 'Where does this story come from?', 'o_own' => 'I wrote it myself', 'o_folk' => 'It is a folk tale, retold in my own words',
        'o_open' => 'Someone else wrote it, and its licence allows sharing', 'source' => 'Source and licence',
        'source_help' => 'Required if someone else wrote it. Liking a book does not mean you may copy it.',
        'agree' => 'This story has no real names, addresses or photos of anyone, and I agree that the school may publish it here.',
        'send' => 'Send to a teacher', 'sent' => 'Sent. Your story will appear after a teacher has read it.',
        'translating' => 'Translation of: %s', 'none' => 'You have not sent any stories yet.', 'edit' => 'Edit', 'read' => 'Read',
        'withdraw' => 'Withdraw', 'withdraw_ask' => 'Withdraw this story? It will no longer be on the site.', 'withdrawn' => 'Story withdrawn.',
        's_pending' => 'Waiting for a teacher', 's_draft' => 'Needs changes', 's_publish' => 'Published', 'feedback' => 'From your teacher',
        'e_title' => 'Add a title of up to 150 characters.', 'e_language' => 'Choose the language of the story.',
        'e_pen' => 'Add a pen name of up to 40 characters.', 'e_body' => 'The story needs 20 to 30,000 characters.',
        'e_origin' => 'Choose where the story comes from.', 'e_source' => 'Add the source and licence.',
        'e_agree' => 'Tick the agreement box before sending.', 'e_limit' => 'You have 5 stories waiting. Send more after a teacher has read some.',
        'e_same' => 'A translation must be in a different language from the original.', 'e_expired' => 'This page was open too long, so nothing was sent. Please send it again.',
        'missing' => 'This page could not be found.', 'home' => 'Back to the stories', 'skip' => 'Skip to content', 'newer' => 'Newer', 'older' => 'Older',
    ],
    'ko' => [
        '_name' => '한국어', 'all' => '전체', 'search' => '이야기 검색', 'write' => '이야기 보내기', 'mine' => '내 이야기',
        'login' => '로그인', 'logout' => '로그아웃', 'interface' => '사이트 언어', 'filter' => '이야기 언어로 찾기',
        'intro' => '우리 학교 학생들이 자기 언어로 들려주는 이야기입니다.', 'empty' => '아직 이야기가 없습니다.',
        'by' => '글: %s', 'anonymous' => '익명', 'also' => '다른 언어로 읽기', 'translate' => '이 이야기 번역하기',
        'title' => '제목', 'language' => '이야기 언어', 'choose' => '언어 선택', 'pen' => '필명',
        'pen_help' => '모두에게 보이는 이름입니다. 실명, 반, 전화번호는 쓰지 마세요.', 'body' => '내용',
        'origin' => '어떤 이야기인가요?', 'o_own' => '내가 직접 썼어요', 'o_folk' => '전래 이야기를 내 말로 다시 썼어요',
        'o_open' => '다른 사람의 글이고, 공유를 허용하는 라이선스가 있어요', 'source' => '출처와 라이선스',
        'source_help' => '다른 사람의 글이면 꼭 적어 주세요. 좋아하는 책이라도 그대로 옮겨 쓰면 안 됩니다.',
        'agree' => '이 이야기에는 누구의 실명, 주소, 사진도 없으며 학교가 이 사이트에 게시하는 데 동의합니다.',
        'send' => '선생님께 보내기', 'sent' => '보냈습니다. 선생님이 읽은 뒤에 사이트에 올라갑니다.',
        'translating' => '원작: %s', 'none' => '아직 보낸 이야기가 없습니다.', 'edit' => '수정', 'read' => '읽기',
        'withdraw' => '이야기 내리기', 'withdraw_ask' => '이 이야기를 내릴까요? 사이트에서 사라집니다.', 'withdrawn' => '이야기를 내렸습니다.',
        's_pending' => '검토 중', 's_draft' => '수정 필요', 's_publish' => '게시됨', 'feedback' => '선생님 말씀',
        'e_title' => '제목을 150자 이내로 적어 주세요.', 'e_language' => '이야기 언어를 선택해 주세요.',
        'e_pen' => '필명을 40자 이내로 적어 주세요.', 'e_body' => '내용은 20자에서 30,000자까지 쓸 수 있습니다.',
        'e_origin' => '어떤 이야기인지 선택해 주세요.', 'e_source' => '출처와 라이선스를 적어 주세요.',
        'e_agree' => '보내기 전에 동의 칸에 표시해 주세요.', 'e_limit' => '검토 중인 이야기가 5개 있습니다. 선생님이 읽은 뒤에 다시 보내 주세요.',
        'e_same' => '번역은 원작과 다른 언어여야 합니다.', 'e_expired' => '페이지를 연 지 오래되어 보내지 못했습니다. 다시 보내 주세요.',
        'missing' => '페이지를 찾을 수 없습니다.', 'home' => '이야기 목록으로', 'skip' => '본문으로 이동', 'newer' => '최신 글', 'older' => '이전 글',
    ],
];

function ths_ui(): string {
    static $ui = null;
    if ($ui !== null) return $ui;
    $asked = $_GET['ui'] ?? $_COOKIE['ths_ui'] ?? '';
    if (is_string($asked) && isset(THS_STRINGS[$asked])) return $ui = $asked;
    foreach (explode(',', $_SERVER['HTTP_ACCEPT_LANGUAGE'] ?? '') as $part) {
        $code = strtolower(substr(trim($part), 0, 2));
        if (isset(THS_STRINGS[$code])) return $ui = $code;
    }
    return $ui = 'vi';
}
function ths_t(string $key, string ...$args): string {
    $text = THS_STRINGS[ths_ui()][$key] ?? THS_STRINGS['vi'][$key];
    return $args ? sprintf($text, ...$args) : $text;
}
add_action('init', function (): void {
    if (isset($_GET['ui']) && $_GET['ui'] === ths_ui() && !headers_sent())
        setcookie('ths_ui', ths_ui(), ['expires' => time() + YEAR_IN_SECONDS, 'path' => '/', 'samesite' => 'Lax', 'secure' => is_ssl(), 'httponly' => true]);
});
