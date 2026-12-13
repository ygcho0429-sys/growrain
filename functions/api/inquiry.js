// Cloudflare Pages Function: POST /api/inquiry
// 상담 신청을 받아 대표 메일로 보냅니다. 브라우저에는 개인정보를 남기지 않습니다.
//
// Cloudflare Pages > Settings > Environment variables 에 아래 값을 넣어야 동작합니다.
//   RESEND_API_KEY  Resend(https://resend.com) API 키 (Secret으로 저장)
//   INQUIRY_TO      접수 메일을 받을 주소 (대표 메일)
//   INQUIRY_FROM    보내는 주소. Resend에서 인증한 도메인의 주소 (예: 상담 <hello@도메인>)
// 값이 없으면 503을 돌려주고, 화면에는 "전송하지 못했습니다" 안내가 뜹니다.

var CONCERNS = ['방향', '홈페이지', '유입', '콘텐츠', '자동화', '기타'];
var TIMINGS = ['이번 달', '다음 달', '탐색 중', ''];

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

function clean(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

export async function onRequestPost(context) {
  var request = context.request;
  var env = context.env;

  var data;
  try {
    data = await request.json();
  } catch (e) {
    return json(400, { ok: false, error: 'bad_json' });
  }

  // 허니팟: 사람에게는 보이지 않는 칸이 채워져 있으면 봇으로 보고 조용히 성공 처리
  if (clean(data.website, 200)) return json(200, { ok: true });

  var name = clean(data.name, 60);
  var phone = clean(data.phone, 20);
  var digits = phone.replace(/\D/g, '');
  var concern = clean(data.concern, 20);
  var timing = clean(data.timing, 20);
  var message = String(data.message == null ? '' : data.message).trim().slice(0, 2000);

  if (!name || digits.length < 9 || CONCERNS.indexOf(concern) < 0 || TIMINGS.indexOf(timing) < 0 || data.agree !== true) {
    return json(400, { ok: false, error: 'invalid' });
  }

  if (!env.RESEND_API_KEY || !env.INQUIRY_TO || !env.INQUIRY_FROM) {
    return json(503, { ok: false, error: 'not_configured' });
  }

  var ip = request.headers.get('CF-Connecting-IP') || '';
  var text = [
    '새 상담 신청이 들어왔습니다.',
    '',
    '성함/업체: ' + name,
    '연락처: ' + phone,
    '급한 고민: ' + concern,
    '시작 시기: ' + (timing || '-'),
    '',
    '문의 내용:',
    message || '-',
    '',
    '접수 시각: ' + new Date().toISOString(),
    '접속 IP: ' + ip
  ].join('\n');

  var res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': 'Bearer ' + env.RESEND_API_KEY,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from: env.INQUIRY_FROM,
      to: [env.INQUIRY_TO],
      subject: '[그로우레인 상담] ' + name + ' · ' + concern,
      text: text
    })
  });

  if (!res.ok) return json(502, { ok: false, error: 'mail_failed' });
  return json(200, { ok: true });
}

export function onRequest() {
  return json(405, { ok: false, error: 'method_not_allowed' });
}
