const videoSites: Record<string, string> = {
  "{count} followers":
    "{count} người theo dõi",
  "Kind":
    "Loại",
  "The site did not answer.":
    "Trang web không phản hồi.",
  "The plugin tried to reach an address it did not list, so Harbor stopped it.":
    "Plugin đã cố truy cập một địa chỉ không có trong danh sách, nên Harbor đã chặn nó.",
  "The site wants you to sign in for this. Harbor can't sign in to video sites.":
    "Trang web yêu cầu bạn đăng nhập. Harbor không thể đăng nhập vào các trang video.",
  "The site wants to check that you are a person. Harbor can't do that check.":
    "Trang web muốn kiểm tra bạn là người thật. Harbor không thể thực hiện bước kiểm tra này.",
  "The site has an age limit on this and wants you to sign in.":
    "Trang web giới hạn độ tuổi với nội dung này và yêu cầu bạn đăng nhập.",
  "The site says this is not available.":
    "Trang web cho biết nội dung này không có sẵn.",
  "This plugin can't do that.":
    "Plugin này không làm được việc đó.",
  "This list has been open for a while. Load it again to go on.":
    "Danh sách này đã mở khá lâu. Hãy tải lại để tiếp tục.",
  "The plugin took too long, so Harbor stopped it.":
    "Plugin mất quá nhiều thời gian, nên Harbor đã dừng nó.",
  "The plugin stopped working. Try again, or check for an update.":
    "Plugin đã ngừng hoạt động. Hãy thử lại hoặc kiểm tra bản cập nhật.",
  "The plugin could not read the site. The site may have changed or blocked it.":
    "Plugin không đọc được trang web. Trang web có thể đã thay đổi hoặc đã chặn nó.",
  "That did not work. Try again.":
    "Không được. Hãy thử lại.",
  "That is not a web address.":
    "Đó không phải là địa chỉ web.",
  "Nothing usable came back from that address.":
    "Địa chỉ đó không trả về gì dùng được.",
  "That address is not a Grayjay plugin or a list of them.":
    "Địa chỉ đó không phải là plugin Grayjay hay danh sách plugin.",
  "The plugin does not match its signature. Someone may have changed it, so Harbor did not add it.":
    "Plugin không khớp với chữ ký của nó. Có thể ai đó đã sửa, nên Harbor không thêm nó.",
  "This plugin needs something Harbor does not have: {name}.":
    "Plugin này cần thứ mà Harbor không có: {name}.",
  "{name} is already added from someone else. Remove it first if you want this one.":
    "{name} đã được thêm từ nơi khác. Hãy gỡ nó trước nếu bạn muốn dùng bản này.",
  "This site only plays in a real web browser, so Harbor can't play it.":
    "Trang này chỉ phát được trong trình duyệt web thật, nên Harbor không phát được.",
  "This video is copy protected, so Harbor can't play it.":
    "Video này được bảo vệ chống sao chép, nên Harbor không phát được.",
  "This video comes in a form Harbor's player can't open yet.":
    "Video này có dạng mà trình phát của Harbor chưa mở được.",
  "The site gave no video to play here.":
    "Trang web không đưa ra video nào để phát ở đây.",
  "Shorts":
    "Shorts",
  "{name} is up to date.":
    "{name} đã là bản mới nhất.",
  "Added {name}. It is under Video sites in the menu.":
    "Đã thêm {name}. Nó nằm trong Trang video ở menu.",
  "Remove {name} from Harbor?":
    "Gỡ {name} khỏi Harbor?",
  "Add a video site":
    "Thêm trang video",
  "Paste the link of a Grayjay plugin, or of a list of them. Harbor shows you what it may do and adds nothing until you say yes.":
    "Dán liên kết của một plugin Grayjay hoặc một danh sách plugin. Harbor sẽ cho bạn biết plugin có thể làm gì và không thêm gì cho đến khi bạn đồng ý.",
  "Plugin link":
    "Liên kết plugin",
  "Harbor comes with no sites of its own. Signing in to a site does not work here, so only what anyone can see without an account shows up.":
    "Harbor không có sẵn trang nào. Đăng nhập vào trang web không dùng được ở đây, nên chỉ hiện những gì ai cũng xem được mà không cần tài khoản.",
  "In that list":
    "Trong danh sách đó",
  "You already have everything in it.":
    "Bạn đã có tất cả mọi thứ trong đó.",
  "Your video sites":
    "Trang video của bạn",
  "No video sites yet":
    "Chưa có trang video nào",
  "Once you add one, Video sites appears in the menu.":
    "Khi bạn thêm một trang, mục Trang video sẽ xuất hiện trong menu.",
  "version {n}":
    "phiên bản {n}",
  "version {n} is ready":
    "phiên bản {n} đã sẵn sàng",
  "Check for update":
    "Kiểm tra cập nhật",
  "Browse, search and play from the sites you added.":
    "Duyệt, tìm kiếm và phát từ các trang bạn đã thêm.",
  "Open Video sites":
    "Mở Trang video",
  "Any address on the internet":
    "Bất kỳ địa chỉ nào trên internet",
  "{host} and everything under it":
    "{host} và mọi thứ bên dưới",
  "The plugin is signed, and the signature fits.":
    "Plugin đã được ký và chữ ký khớp.",
  "The plugin is not signed, so Harbor can't tell if someone changed it.":
    "Plugin chưa được ký, nên Harbor không biết có ai đã sửa nó hay không.",
  "It can run code it gets from those addresses. That code stays locked in with the plugin.":
    "Nó có thể chạy mã lấy từ các địa chỉ đó. Mã này bị nhốt bên trong plugin.",
  "It can't see your files, your accounts or the rest of Harbor.":
    "Nó không thấy được tệp, tài khoản của bạn hay phần còn lại của Harbor.",
  "Harbor can't sign in to video sites, so parts that need an account won't work.":
    "Harbor không thể đăng nhập vào các trang video, nên những phần cần tài khoản sẽ không dùng được.",
  "The site may ask to check that you are a person. Harbor can't do that check, so it stops there.":
    "Trang web có thể yêu cầu kiểm tra bạn là người thật. Harbor không thể làm bước này, nên sẽ dừng ở đó.",
  "Update {name}?":
    "Cập nhật {name}?",
  "Add {name}?":
    "Thêm {name}?",
  "Harbor did not make it and has not checked it. Only go on if you trust the people behind it.":
    "Harbor không tạo ra nó và chưa kiểm tra nó. Chỉ tiếp tục nếu bạn tin người tạo ra nó.",
  "Made by":
    "Tạo bởi",
  "It does not say":
    "Không nêu rõ",
  "Comes from":
    "Đến từ",
  "What it says":
    "Mô tả của nó",
  "New addresses it may contact":
    "Địa chỉ mới nó có thể liên hệ",
  "Addresses it may contact":
    "Địa chỉ nó có thể liên hệ",
  "The plugin said: {message}":
    "Plugin cho biết: {message}",
  "1 view":
    "1 lượt xem",
  "Opens in your browser":
    "Mở trong trình duyệt của bạn",
  "{count} likes":
    "{count} lượt thích",
  "No comments.":
    "Chưa có bình luận.",
  "Video site":
    "Trang video",
  "Manage sites":
    "Quản lý trang",
  "This site has nothing on its home page. Try a search.":
    "Trang này không có gì ở trang chủ. Hãy thử tìm kiếm.",
  "Nothing found for {query}.":
    "Không tìm thấy gì cho {query}.",
  "Results for {q}":
    "Kết quả cho {q}",
  "Channels":
    "Kênh",
  "Video sites":
    "Trang video",
};

export default videoSites;
