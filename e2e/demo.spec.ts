// Kịch bản trình diễn khoảng 5 phút, chạy tự động và chụp ảnh từng màn hình cho báo cáo.
import { expect, test, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

const FIG = path.resolve(import.meta.dirname, '../../report/figures')
fs.mkdirSync(FIG, { recursive: true })

async function shot(page: Page, name: string, fullPage = false) {
  await page.waitForTimeout(1100) // chờ hiệu ứng chuyển động chạy xong
  await page.screenshot({ path: path.join(FIG, `app_${name}.png`), fullPage })
}

async function go(page: Page, id: string) {
  await page.getByTestId(`nav-${id}`).click()
  await expect(page.getByTestId(`page-${id}`)).toBeVisible({ timeout: 15000 }) // lần đầu gọi pyFDM có thể chậm
}

test.describe.configure({ mode: 'serial' })

test('Kịch bản demo đầy đủ', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(String(e)))
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('dss-theme', 'light'))
  await page.reload()

  // 1. Tổng quan và dữ liệu
  await expect(page.getByTestId('page-overview')).toBeVisible()
  await expect(page.getByText('4', { exact: true }).first()).toBeVisible()
  await shot(page, '01_tong_quan')

  await go(page, 'data')
  await expect(page.getByTestId('matrix-table')).toBeVisible()
  await expect(page.locator('[data-testid^="cell-"]')).toHaveCount(60)
  await shot(page, '02_du_lieu')
  // nhập sai một ô (l > m) → ô bị tô đỏ, không cho lưu
  const l = page.getByLabel('A2 C1 l')
  await l.fill('0,9')
  await expect(page.getByTestId('data-issues')).toBeVisible()
  await expect(page.getByTestId('save-data')).toBeDisabled()
  await shot(page, '03_du_lieu_loi')
  await l.fill('0,375')
  await expect(page.getByTestId('data-issues')).toBeHidden()
  // gõ từng phím thật, kể cả dấu phẩy thập phân
  const u = page.getByLabel('A2 C1 u')
  await u.fill('')
  await u.pressSequentially('0,9')
  await expect(u).toHaveValue('0,9')
  await expect(page.getByTestId('data-issues')).toBeHidden()
  await expect(page.getByTestId('save-data')).toBeEnabled()
  await u.fill('')
  await u.pressSequentially('0.')
  await expect(u).toHaveValue('0.')
  await page.getByRole('button', { name: 'Hủy sửa' }).click()
  await expect(u).toHaveValue('0,857')
  await expect(page.getByTestId('save-data')).toBeDisabled()
  await page.getByTestId('data-tabs').getByText('Từ điển tiêu chí').click()
  await expect(page.getByTestId('criteria-dict')).toBeVisible()
  await shot(page, '04_tu_dien')

  // 2. Kết quả: A1 thắng, khớp bài báo
  await go(page, 'overview')
  await page.getByTestId('start-paper').click()
  await expect(page.getByTestId('page-results')).toBeVisible()
  await expect(page.getByTestId('kpi-winner')).toContainText('A1')
  await expect(page.getByTestId('kpi-paper')).toContainText('Khớp')
  await expect(page.getByTestId('cc-chart')).toContainText('A1 > A4 > A2 > A3')
  await shot(page, '05_ket_qua')

  // 3. Vì sao A4 nhì: nhờ phí vận chuyển (C2)
  const ex = page.getByTestId('explanation')
  await expect(ex).toContainText('A4 xếp trên A2 chủ yếu nhờ C2')
  await ex.scrollIntoViewIfNeeded()
  await shot(page, '06_giai_thich')
  await page.getByTestId('step-6').click()
  await page.getByTestId('steps').scrollIntoViewIfNeeded()
  await shot(page, '07_tung_buoc')

  // 4. Độ nhạy: bỏ C2 thì A2 lên nhất
  await go(page, 'sensitivity')
  await expect(page.getByTestId('changed-list')).toHaveText('C2, C4, C11')
  await expect(page.getByTestId('drop-C2')).toContainText('A2 > A1 > A3 > A4')
  await shot(page, '08_do_nhay')
  await page.getByTestId('tornado').scrollIntoViewIfNeeded()
  await shot(page, '09_tornado_montecarlo')

  // 5. Bản đồ vùng thắng: kịch bản hiện tại nằm sát ranh giới
  await go(page, 'map')
  await expect(page.getByTestId('winner-map').locator('svg[role="img"] rect').first()).toBeVisible()
  await expect(page.getByTestId('map-text')).toContainText('A1 thắng')
  const svg = page.getByTestId('winner-map').locator('svg[role="img"]')
  const box = (await svg.boundingBox())!
  await page.mouse.move(box.x + 52 + 30, box.y + 10 + 200)
  await expect(page.getByTestId('hover-info')).toBeVisible()
  await shot(page, '10_ban_do_vung_thang', true)
  await page.getByTestId('axis-x').selectOption('Kinh tế')
  await page.getByTestId('axis-y').selectOption('Môi trường')
  await expect(page.getByTestId('winner-map')).toBeVisible()
  await page.waitForTimeout(800)
  await shot(page, '11_ban_do_nhom', true)

  // 6. Máy đàm phán: A2 cần cải thiện phí vận chuyển bao nhiêu
  await go(page, 'goal')
  await page.getByTestId('seek-supplier').selectOption('A2')
  await page.getByTestId('seek-criterion').selectOption('C2')
  await page.getByTestId('seek-run').click()
  await expect(page.getByTestId('seek-text')).toContainText('A2 cần nâng điểm C2')
  await expect(page.getByTestId('seek-text')).toContainText('để vượt A1')
  await shot(page, '12_may_dam_phan')
  await page.getByTestId('seek-all').click()
  await expect(page.getByTestId('seek-all-table')).toBeVisible()
  await expect(page.getByTestId('seek-all-table').locator('tbody tr').first()).toContainText('A2')
  await page.getByTestId('seek-all-table').scrollIntoViewIfNeeded()
  await shot(page, '13_tim_tat_ca')

  // 7. Đối chiếu bài báo
  await go(page, 'compare')
  await expect(page.getByTestId('cmp-all')).toContainText('Khớp hoàn toàn')
  await shot(page, '14_doi_chieu')

  // 8. Trọng số: tắt C2 → A2 lên nhất (what-if), lưu kịch bản, so sánh, xuất PDF
  await go(page, 'scenarios')
  await page.getByTestId('scenario-name').fill('Trọng số bài báo')
  await page.getByTestId('scenario-save').click()
  await expect(page.getByTestId('scenario-list')).toContainText('A1 > A4 > A2 > A3')

  await go(page, 'weights')
  await page.getByTestId('active-C2').uncheck()
  await expect(page.getByTestId('live-winner')).toHaveText('A2')
  await expect(page.getByTestId('weight-total')).toContainText('100%')
  await shot(page, '15_trong_so')

  await go(page, 'scenarios')
  await page.getByTestId('scenario-name').fill('Bỏ chi phí vận chuyển')
  await page.getByTestId('scenario-save').click()
  await expect(page.getByTestId('scenario-compare')).toContainText('Các kịch bản cho đề xuất khác nhau')
  await shot(page, '16_kich_ban')
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-testid^="pdf-"]').first().click(),
  ])
  expect(dl.suggestedFilename()).toMatch(/\.pdf$/)
  const pdfPath = test.info().outputPath('kich_ban_mau.pdf')
  await dl.saveAs(pdfPath)
  expect(fs.readFileSync(pdfPath).subarray(0, 4).toString()).toBe('%PDF')

  // 9. Nền tối
  await page.getByTestId('theme-toggle').click()
  await go(page, 'results')
  await shot(page, '17_ket_qua_toi')
  await go(page, 'map')
  // C2 đang tắt: trục phải tự chuyển sang tiêu chí hợp lệ, không báo lỗi
  await expect(page.getByTestId('winner-map').locator('svg[role="img"] rect').first()).toBeVisible()
  await expect(page.locator('[role="alert"]')).toHaveCount(0)
  await expect(page.getByTestId('axis-x')).not.toHaveValue('C2')
  // máy đàm phán cũng không được gửi C2 đã tắt
  await go(page, 'goal')
  await expect(page.getByTestId('seek-criterion')).not.toHaveValue('C2')
  await page.getByTestId('seek-run').click()
  await expect(page.getByTestId('seek-text')).toBeVisible()
  await expect(page.locator('[role="alert"]')).toHaveCount(0)
  // bật lại C2, chụp bản đồ ở chế độ tối
  await go(page, 'weights')
  await page.getByTestId('active-C2').check()
  await expect(page.getByTestId('live-winner')).toHaveText('A1')
  await go(page, 'map')
  await page.getByRole('button', { name: 'C2 × C4' }).click()
  await expect(page.getByTestId('map-text')).toContainText('A1 thắng')
  await shot(page, '18_ban_do_toi', true)
  await page.getByTestId('theme-toggle').click()

  expect(errors).toEqual([])
})

test('Màn hình 1366×768: không tràn ngang', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto('/')
  for (const id of ['overview', 'data', 'weights', 'results', 'sensitivity', 'map', 'goal', 'compare', 'scenarios']) {
    await page.getByTestId(`nav-${id}`).click()
    await expect(page.getByTestId(`page-${id}`)).toBeVisible()
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(over, `trang ${id} tràn ngang`).toBeLessThanOrEqual(1)
  }
})

test('Bàn phím: điều hướng được bằng Tab và Enter', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('nav-results').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('page-results')).toBeVisible()
})
