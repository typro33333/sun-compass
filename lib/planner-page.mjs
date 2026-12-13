// The compass and planner share controls, but have distinct public entry pages.
export function plannerPage(html) {
  return html.replace('<title>Hướng Nắng — La bàn mặt trời</title>', '<title>Hướng Nắng — Tính toán &amp; bố trí pin mặt trời</title>')
    .replace(/<meta name="description" content="[^"]*">/, '<meta name="description" content="Bố trí tấm pin trên mái nhà trong mô phỏng 3D, xem bóng che theo giờ và ước tính sản lượng điện mặt trời.">')
    .replace('class="brand-sub">LA BÀN MẶT TRỜI', 'class="brand-sub">MÔ PHỎNG ĐIỆN MẶT TRỜI')
    .replace('Đi theo ánh nắng.', 'Đặt tấm pin của bạn. Đón trọn nắng.')
    .replace('Biết mặt trời ở đâu. Chọn khoảnh khắc của bạn.', 'Bố trí trên mái, khám phá ánh sáng và dự đoán điện năng trong một không gian riêng.');
}
