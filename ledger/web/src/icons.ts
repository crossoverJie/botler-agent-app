// 内联 SVG 图标集(静态资源,绝不拼接用户输入)。
// 通过 h('span', { html: icon(...) }) 注入,内容固定、无 XSS 风险。

const wrap = (inner: string, cls = ''): string =>
  `<svg class="${cls}" viewBox="0 0 24 24" width="16" height="16" fill="none" ` +
  `stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;

export type IconName = 'income' | 'expense' | 'refund' | 'up' | 'down' | 'flat' | 'eye' | 'eyeOff' | 'share' | 'copy' | 'printer' | 'camera';

export function icon(name: IconName): string {
  switch (name) {
    case 'income': // 收入 ↑ 绿
      return wrap('<line x1="12" y1="19" x2="12" y2="5"/><polyline points="6 11 12 5 18 11"/>', 'ic-income');
    case 'expense': // 支出 ↓ 红
      return wrap('<line x1="12" y1="5" x2="12" y2="19"/><polyline points="6 13 12 19 18 13"/>', 'ic-expense');
    case 'refund': // 退款 ↺
      return wrap('<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>', 'ic-refund');
    case 'up': // 环比上升(支出变多=坏,红)
      return wrap('<polyline points="18 15 12 9 6 15"/>', 'ic-up');
    case 'down': // 环比下降(支出变少=好,绿)
      return wrap('<polyline points="6 9 12 15 18 9"/>', 'ic-down');
    case 'flat':
      return wrap('<line x1="5" y1="12" x2="19" y2="12"/>', 'ic-flat');
    case 'eye': // 显示金额
      return wrap('<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/>', 'ic-eye');
    case 'eyeOff': // 屏蔽金额
      return wrap('<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>', 'ic-eye-off');
    case 'share': // 分享(节点)
      return wrap('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>', 'ic-share');
    case 'copy': // 复制
      return wrap('<rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>', 'ic-copy');
    case 'printer': // 打印
      return wrap('<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>', 'ic-printer');
    case 'camera': // 截图
      return wrap('<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>', 'ic-camera');
  }
}
