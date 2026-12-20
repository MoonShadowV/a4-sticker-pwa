interface HelpModalProps {
  onClose: () => void;
}

export function HelpModal({ onClose }: HelpModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="sheet-enter flex max-h-[86dvh] w-full max-w-[460px] flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#e5dfd5] px-4 py-3.5">
          <h2 className="text-[15px] font-bold text-[#2c2721]">使用与打印小贴士</h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] rounded-lg px-2.5 text-[13px] font-semibold text-[#766d62]"
          >
            关闭
          </button>
        </div>

        <div className="overscroll-contain space-y-3 overflow-y-auto p-4 pb-6 text-[13px] leading-relaxed text-[#4f4840]">
          <section className="rounded-xl border border-[#e5dfd5] bg-[#faf8f5] p-3.5">
            <h3 className="mb-1.5 font-bold text-[#2c2721]">🔒 隐私与离线使用</h3>
            <p className="text-[#766d62]">
              所有照片均仅在你的设备本地处理，不会上传到任何服务器。在 iPhone Safari 点底部
              <strong className="text-[#2c2721]">「分享 → 添加到主屏幕」</strong>
              ，之后断网也能直接打开使用，切后台草稿自动保留。
            </p>
          </section>

          <section className="rounded-xl border border-[#e5dfd5] bg-[#faf8f5] p-3.5">
            <h3 className="mb-1.5 font-bold text-[#2c2721]">🖨️ A4 贴纸打印 3 步避坑</h3>
            <ol className="list-decimal space-y-1.5 pl-4 text-[#766d62]">
              <li>
                导出高清图片发送到电脑后，纸张选 <strong className="text-[#2c2721]">A4</strong>、缩放务必选{' '}
                <strong className="text-[#2c2721]">100% / 实际大小</strong>（不要选“缩放至适合页面”）。
              </li>
              <li>
                纸张类型按贴纸表面选 <strong className="text-[#2c2721]">照片纸 / 哑光照片纸</strong>
                ，画质选高，色彩更通透且不易洇墨。
              </li>
              <li>
                背胶贴纸较厚，若打印机有 <strong className="text-[#2c2721]">后部直通进纸口</strong>
                ，优先走后进纸避免压痕与卡纸。
              </li>
            </ol>
          </section>

          <section className="rounded-xl border border-[#e5dfd5] bg-[#faf8f5] p-3.5">
            <h3 className="mb-1.5 font-bold text-[#2c2721]">✂️ 小技巧</h3>
            <p className="text-[#766d62]">
              首次打印建议在「打印 → 进阶选项」开启 <strong className="text-[#2c2721]">5cm 校准尺</strong>
              ，先用普通 A4 白纸打 1 张量一下长度是否为 5.0cm，再换贴纸正式打印。
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
