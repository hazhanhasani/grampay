export const CHECKOUT_HTML = String.raw`<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#eaf4ee">
<meta name="color-scheme" content="light">
<meta name="robots" content="noindex,nofollow">
<title>پرداخت امن | GRAM PAY</title>
<style>
:root{color-scheme:light;--bg:#edf5f0;--surface:#fff;--ink:#15251e;--muted:#74817a;--line:#e1eae4;--green:#087b56;--green2:#17a873;--deep:#073c2b;--soft:#e5f5ec;--soft2:#f2faf5;--danger:#a53b36;--gold:#a77b32;--shadow:0 22px 65px rgba(13,64,43,.10)}
*{box-sizing:border-box}
html,body{margin:0;min-height:100%;background:var(--bg);color:var(--ink)}
body{min-height:100vh;min-height:100dvh;padding:24px 14px 34px;display:grid;place-items:center;overflow-x:hidden;font-family:Vazirmatn,IRANSansX,"Segoe UI",Tahoma,Arial,sans-serif;-webkit-font-smoothing:antialiased}
body:before,body:after{content:"";position:fixed;z-index:0;pointer-events:none;border-radius:48%;filter:blur(.2px)}
body:before{width:650px;height:300px;top:-190px;right:-170px;transform:rotate(-13deg);background:linear-gradient(135deg,#d9f3e5 4%,#b5e8cf 56%,rgba(180,232,207,0) 100%)}
body:after{width:520px;height:260px;bottom:-180px;left:-180px;transform:rotate(12deg);background:linear-gradient(135deg,rgba(193,235,213,0),#d5efe1 70%,#e8f6ee)}
button{font:inherit;cursor:pointer}
button:focus-visible{outline:3px solid rgba(23,168,115,.35);outline-offset:3px}
.shell{position:relative;z-index:1;width:min(100%,560px);margin:auto}
.brand-wrap{display:grid;justify-items:center;margin:0 auto 23px}
.brand{display:flex;align-items:center;justify-content:center;gap:12px;direction:ltr;color:var(--deep);font-size:25px;font-weight:950;letter-spacing:.055em;line-height:1}
.brand-mark{width:52px;height:52px;display:grid;place-items:center;border-radius:17px;background:linear-gradient(145deg,#20c486,#08734e 72%);box-shadow:0 9px 24px rgba(8,123,86,.23);color:white;font-size:30px;font-weight:950}
.brand-mark span{transform:translateY(-1px)}
.tagline{display:flex;align-items:center;justify-content:center;gap:12px;margin:12px 0 0;color:#6e8178;font-size:12px;font-weight:700;letter-spacing:.015em}
.tagline:before,.tagline:after{content:"";width:38px;height:1px;background:#b8d7c6}
.card{position:relative;overflow:hidden;border:1px solid rgba(255,255,255,.92);border-radius:31px;padding:24px 24px 20px;background:rgba(255,255,255,.96);box-shadow:var(--shadow);backdrop-filter:blur(14px)}
.card:before{content:"";position:absolute;inset:0 0 auto;height:5px;background:linear-gradient(90deg,#24bb81,#0c7953,#b5e8cd)}
.topline{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:22px;direction:ltr}.secure{direction:rtl}
.secure{display:flex;align-items:center;gap:8px;color:var(--green);font-size:13px;font-weight:850}
.secure svg{width:22px;height:22px;stroke:currentColor;fill:none;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.lang{min-width:55px;height:42px;border:1px solid var(--line);border-radius:14px;background:#fff;color:var(--ink);font-size:13px;font-weight:750;box-shadow:0 3px 9px rgba(20,50,35,.035)}
.heading-row{display:flex;align-items:center;gap:14px;margin-bottom:22px}
.heading-icon{flex:none;width:62px;height:62px;display:grid;place-items:center;border-radius:20px;background:linear-gradient(145deg,#e9faf0,#c9efda);color:var(--deep)}
.heading-icon svg{width:31px;height:31px;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.heading-copy{min-width:0;flex:1}
.title{margin:0;color:#15231d;font-size:clamp(21px,5vw,27px);font-weight:950;line-height:1.55}
.merchant{display:flex;align-items:center;gap:8px;margin:5px 0 0;color:var(--muted);font-size:13px;font-weight:650;overflow-wrap:anywhere}
.merchant svg{width:18px;height:18px;flex:none;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.amount-card{position:relative;isolation:isolate;overflow:hidden;min-height:146px;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:22px 23px;margin-bottom:15px;direction:ltr;border:1px solid rgba(30,184,122,.35);border-radius:25px;background:linear-gradient(115deg,#159a68 0%,#08794f 46%,#063b2b 100%);box-shadow:0 13px 26px rgba(5,93,59,.18);color:#fff}
.amount-card:before{content:"";position:absolute;z-index:-1;width:310px;height:180px;left:-65px;bottom:-115px;border:1px solid rgba(177,255,215,.27);border-radius:50%;box-shadow:0 0 0 16px rgba(177,255,215,.035),0 0 0 34px rgba(177,255,215,.025)}
.amount-card:after{content:"";position:absolute;z-index:-1;width:230px;height:230px;right:-125px;top:-170px;border-radius:50%;background:rgba(255,255,255,.10);filter:blur(1px)}
.amount-art{flex:none;width:116px;height:94px;display:grid;place-items:center;opacity:.98}
.amount-art svg{width:116px;height:94px;overflow:visible}
.amount-content{min-width:0;text-align:right}
.amount-content>span{display:block;margin-bottom:8px;color:#c7e9d8;font-size:12px;font-weight:750}
.amount-line{display:flex;align-items:baseline;justify-content:flex-start;gap:9px;direction:rtl;white-space:nowrap}
.amount-line strong{font-size:clamp(27px,7vw,39px);font-weight:950;letter-spacing:.015em;line-height:1.25}
.amount-line small{font-size:13px;color:#d4eee0;font-weight:750}
.details{display:grid;gap:11px;margin-top:14px}
.detail{display:flex;align-items:center;gap:13px;min-width:0;padding:15px 14px;border:1px solid #e1eae4;border-radius:20px;background:linear-gradient(145deg,#fff,#fbfdfb);box-shadow:0 5px 15px rgba(17,58,37,.035)}
.detail-icon{flex:none;width:45px;height:45px;display:grid;place-items:center;border-radius:14px;background:linear-gradient(145deg,#eaf8f0,#d8f1e3);color:var(--green)}
.detail-icon svg{width:23px;height:23px;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.detail-main{min-width:0;flex:1;display:grid;gap:5px}
.detail-label{color:var(--muted);font-size:11px;font-weight:750;line-height:1.5}
.detail-value{display:block;color:#18251f;font-size:clamp(15px,4.2vw,21px);font-weight:950;line-height:1.5;direction:ltr;text-align:left;overflow-wrap:anywhere;letter-spacing:.025em}
.detail-value.name{direction:rtl;text-align:right;font-size:16px;letter-spacing:0}
.detail-value.missing{color:var(--gold);font-size:12px;font-weight:750}
.copy{flex:none;min-width:76px;height:42px;display:flex;align-items:center;justify-content:center;gap:7px;border:1px solid #cce9d8;border-radius:13px;background:linear-gradient(145deg,#e8f8ef,#d4f1e1);color:#08734e;font-size:11px;font-weight:900;transition:transform .15s,box-shadow .15s}
.copy:active{transform:scale(.97)}
.copy svg{width:17px;height:17px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.instructions{display:flex;align-items:flex-start;gap:10px;margin:17px 3px 0;color:#697870;font-size:12px;line-height:2.05;font-weight:550}
.instructions svg{flex:none;width:20px;height:20px;margin-top:3px;stroke:#74817a;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.status{margin-top:16px;padding:14px 15px;border:1px solid transparent;border-radius:18px;background:#f1f5f2;color:#69766f;font-size:12px;font-weight:700;line-height:1.95}
.status.loading{background:#f5f8f6;border-color:#e5ece7}
.status.pending{display:flex;align-items:center;gap:10px;background:linear-gradient(110deg,#e8f8ef,#d9f1e4);border-color:#d0ebdb;color:#075d40}
.status.pending:before{content:"✓";flex:none;width:34px;height:34px;display:grid;place-items:center;border:2px solid #159c68;border-radius:50%;color:#0a8c5c;font-size:20px;font-weight:950}
.status.warning{background:#fff8e9;border-color:#f1dfb8;color:#815d20}
.status.paid{background:#e8f8ef;border-color:#cfeadb;color:#08734e}
.status.error{background:#fbefee;border-color:#f0d7d5;color:var(--danger)}
.refresh{width:100%;min-height:62px;display:flex;align-items:center;justify-content:center;gap:12px;margin-top:15px;border:1px solid #21a976;border-radius:19px;background:linear-gradient(105deg,#11875b,#076442 62%,#06452f);box-shadow:0 10px 24px rgba(7,107,69,.20);color:#fff;font-size:14px;font-weight:950;transition:filter .15s,transform .15s}
.refresh:active{transform:translateY(1px);filter:brightness(.97)}
.refresh:disabled{opacity:.55;cursor:wait}
.refresh svg{width:21px;height:21px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.card-footer{display:flex;align-items:center;justify-content:center;gap:10px;margin-top:19px;padding-top:14px;border-top:1px solid #edf1ee;color:#7a8780;font-size:10px;font-weight:650;text-align:center;line-height:1.8}
.card-footer svg{width:17px;height:17px;flex:none;stroke:#87958d;fill:none;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.foot{margin:18px 0 0;color:#7c8982;font-size:11px;text-align:center;line-height:1.9}
.hidden{display:none!important}
@media(max-width:430px){body{padding:18px 12px 28px}.brand{font-size:23px}.brand-mark{width:48px;height:48px}.brand-wrap{margin-bottom:18px}.card{padding:20px 16px 17px;border-radius:26px}.topline{margin-bottom:18px}.heading-row{gap:11px;margin-bottom:18px}.heading-icon{width:54px;height:54px;border-radius:17px}.amount-card{min-height:126px;padding:18px 16px;border-radius:21px}.amount-art{width:91px;height:80px}.amount-art svg{width:94px;height:80px}.amount-line strong{font-size:29px}.detail{gap:10px;padding:13px 11px;border-radius:17px}.detail-icon{width:40px;height:40px;border-radius:12px}.detail-value{font-size:16px}.detail-value.name{font-size:15px}.copy{min-width:68px;height:40px}.refresh{min-height:58px}}
@media(max-width:360px){.amount-art{width:70px}.amount-art svg{width:76px}.amount-line{gap:5px}.amount-line strong{font-size:25px}.detail{gap:8px;padding:12px 9px}.detail-icon{width:35px;height:35px}.copy{min-width:61px;font-size:10px}}
</style>
</head>
<body>
<main class="shell">
  <header class="brand-wrap">
    <div class="brand"><span class="brand-word">GRAM PAY</span><span class="brand-mark"><span>G</span></span></div>
    <p class="tagline"><span>پرداخت امن و سریع</span></p>
  </header>
  <section class="card" aria-label="GRAM PAY secure checkout">
    <div class="topline">
      <button class="lang" id="langToggle" type="button" aria-label="Change language">EN</button>
      <div class="secure"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 20 6v5.5c0 4.7-3.1 7.8-8 9.5-4.9-1.7-8-4.8-8-9.5V6l8-3Z"/><path d="m8.5 12 2.2 2.2 4.8-5"/></svg><span id="eyebrow">پرداخت امن</span></div>
    </div>
    <div class="heading-row">
      <div class="heading-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 8h14l1 12H4L5 8Z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/></svg></div>
      <div class="heading-copy">
        <h1 class="title" id="title">پرداخت سفارش</h1>
        <p class="merchant" id="merchant"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16v10H4z"/><path d="m3 10 2-6h14l2 6M8 20v-6h4v6M3 10a2 2 0 0 0 4 0 2 2 0 0 0 4 0 2 2 0 0 0 4 0 2 2 0 0 0 4 0 2 2 0 0 0 4 0"/></svg><span></span></p>
      </div>
    </div>
    <div id="loading" class="status loading" role="status">در حال دریافت اطلاعات فاکتور…</div>
    <div id="payment" class="hidden">
      <section class="amount-card" aria-label="Order amount">
        <div class="amount-art" aria-hidden="true">
          <svg viewBox="0 0 132 104">
            <defs><linearGradient id="cardGlow" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#bfffe0" stop-opacity=".92"/><stop offset="1" stop-color="#4bd69a" stop-opacity=".38"/></linearGradient></defs>
            <g transform="translate(9 17) rotate(-13 50 34)">
              <rect x="4" y="4" width="91" height="58" rx="12" fill="#d9fff0" fill-opacity=".12" stroke="#baffdd" stroke-opacity=".75" stroke-width="1.5"/>
              <rect x="12" y="12" width="91" height="58" rx="12" fill="url(#cardGlow)" fill-opacity=".42" stroke="#d4ffe9" stroke-width="1.5"/>
              <rect x="22" y="26" width="18" height="14" rx="3" fill="#d8ffe9" fill-opacity=".85"/>
              <path d="M31 26v14M22 33h18" stroke="#59c98f" stroke-width="1.2"/>
              <path d="M52 51h34" stroke="#d6ffea" stroke-opacity=".8" stroke-width="3" stroke-linecap="round"/>
            </g>
            <path d="M6 88c27-24 57-28 91-11" stroke="#baffdd" stroke-opacity=".55" stroke-width="1.4" fill="none"/>
          </svg>
        </div>
        <div class="amount-content">
          <span id="orderAmountLabel">مبلغ سفارش</span>
          <div class="amount-line"><strong id="orderAmount">—</strong><small id="tomanUnit">تومان</small></div>
        </div>
      </section>
      <div class="details">
        <div class="detail">
          <div class="detail-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.3"/><path d="M5 20c.5-3.4 3.1-5.3 7-5.3s6.5 1.9 7 5.3"/></svg></div>
          <div class="detail-main"><span class="detail-label" id="holderLabel">نام صاحب حساب مقصد</span><strong class="detail-value name" id="cardHolderName">—</strong></div>
        </div>
        <div class="detail">
          <div class="detail-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M3 9h18M7 15h3"/></svg></div>
          <div class="detail-main"><span class="detail-label" id="cardLabel">شماره کارت مقصد</span><strong class="detail-value" id="cardNumber">—</strong></div>
          <button class="copy" id="copyCard" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg><span id="copyCardLabel">کپی</span></button>
        </div>
        <div class="detail">
          <div class="detail-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><ellipse cx="9" cy="6" rx="6" ry="2.5"/><path d="M3 6v5c0 1.4 2.7 2.5 6 2.5 1 0 1.9-.1 2.7-.3M3 11v5c0 1.4 2.7 2.5 6 2.5 1 0 1.9-.1 2.7-.3M15 10c0-1.4 1.3-2.5 3-2.5s3 1.1 3 2.5-1.3 2.5-3 2.5-3-1.1-3-2.5Z"/><path d="M15 10v5c0 1.4 1.3 2.5 3 2.5s3-1.1 3-2.5v-5"/></svg></div>
          <div class="detail-main"><span class="detail-label" id="exactLabel">مبلغ دقیق واریز (ریال)</span><strong class="detail-value" id="exactAmount">—</strong></div>
          <button class="copy" id="copyAmount" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg><span id="copyAmountLabel">کپی</span></button>
        </div>
      </div>
      <p class="instructions" id="instructions"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/></svg><span>از اپلیکیشن بانکی خود، مبلغ دقیق ریالی را به شماره کارت بالا واریز کنید. پس از پرداخت، وضعیت سفارش را از همین صفحه بررسی کنید.</span></p>
    </div>
    <div class="status hidden" id="status" role="status" aria-live="polite"></div>
    <button class="refresh hidden" id="refresh" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.6 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 12.4-3"/></svg><span id="refreshLabel">بررسی وضعیت پرداخت</span></button>
    <div class="card-footer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 20 6v5.5c0 4.7-3.1 7.8-8 9.5-4.9-1.7-8-4.8-8-9.5V6l8-3Z"/><path d="m8.5 12 2.2 2.2 4.8-5"/></svg><span id="cardFooter">پرداخت و پیگیری سفارش در محیط امن GRAM PAY</span></div>
  </section>
  <p class="foot" id="foot">پرداخت امن و پیگیری سفارش با GRAM PAY</p>
</main>
<script>
(()=> {
  const token=(location.pathname.match(/^\/pay\/([a-f0-9]{32})$/i)||[])[1];
  const $=id=>document.getElementById(id);
  let language=(navigator.language||"fa").toLowerCase().startsWith("fa")?"fa":"en";
  let lastInvoice=null;
  const words={
    fa:{eyebrow:"پرداخت امن",title:"پرداخت سفارش",order:"مبلغ سفارش",toman:"تومان",holder:"نام صاحب حساب مقصد",holderMissing:"نام صاحب حساب هنوز ثبت نشده است",holderMissingWarning:"نام صاحب حساب مقصد در تنظیمات ثبت نشده است؛ پیش از واریز، مشخصات گیرنده را با پذیرنده تطبیق دهید.",card:"شماره کارت مقصد",exact:"مبلغ دقیق واریز (ریال)",copy:"کپی",instructions:"از اپلیکیشن بانکی خود، مبلغ دقیق ریالی را به شماره کارت بالا واریز کنید. پس از پرداخت، وضعیت سفارش را از همین صفحه بررسی کنید.",refresh:"بررسی وضعیت پرداخت",loading:"در حال دریافت اطلاعات فاکتور…",pending:"فاکتور آماده پرداخت است. لطفاً مبلغ دقیق را واریز کنید.",paid:"پرداخت ریالی تأیید شد؛ انتقال GRAM توسط مدیر در حال انجام است.",sent:"پرداخت و ارسال GRAM با موفقیت ثبت شد.",review:"وضعیت این پرداخت نیازمند بررسی پشتیبانی است.",expired:"مهلت این فاکتور به پایان رسیده است. لطفاً از پذیرنده فاکتور جدید دریافت کنید.",cancelled:"این فاکتور لغو شده است.",unavailable:"اطلاعات پرداخت در حال حاضر در دسترس نیست. با پذیرنده تماس بگیرید.",notFound:"فاکتور پیدا نشد یا لینک آن معتبر نیست.",copyDone:"کپی شد",foot:"پرداخت امن و پیگیری سفارش با GRAM PAY",cardFooter:"پرداخت و پیگیری سفارش در محیط امن GRAM PAY"},
    en:{eyebrow:"SECURE PAYMENT",title:"Complete your payment",order:"Order amount",toman:"Toman",holder:"Recipient account holder",holderMissing:"Account holder name is not configured",holderMissingWarning:"The recipient account holder name is not configured. Please confirm the recipient with the merchant before transferring.",card:"Recipient card number",exact:"Exact transfer amount (IRR)",copy:"Copy",instructions:"Transfer the exact rial amount to the card above using your banking app. Return to this page to check the payment status.",refresh:"Check payment status",loading:"Loading invoice details…",pending:"Your invoice is ready. Please transfer the exact amount shown.",paid:"Your fiat payment is confirmed; GRAM is awaiting manual transfer by the operator.",sent:"Your payment and GRAM transfer have both been recorded.",review:"This payment requires a support review.",expired:"This invoice has expired. Please ask the merchant for a new invoice.",cancelled:"This invoice has been cancelled.",unavailable:"Payment details are currently unavailable. Contact the merchant.",notFound:"Invoice not found or the link is invalid.",copyDone:"Copied",foot:"Secure payment and order tracking by GRAM PAY",cardFooter:"Secure payment and order tracking by GRAM PAY"}
  };
  function t(key){return words[language][key]||key;}
  function format(value){return new Intl.NumberFormat(language==="fa"?"fa-IR":"en-US").format(Number(value||0));}
  function applyLanguage(){
    document.documentElement.lang=language;document.documentElement.dir=language==="fa"?"rtl":"ltr";
    $("eyebrow").textContent=t("eyebrow");$("title").textContent=t("title");$("orderAmountLabel").textContent=t("order");$("tomanUnit").textContent=t("toman");$("holderLabel").textContent=t("holder");$("cardLabel").textContent=t("card");$("exactLabel").textContent=t("exact");$("copyCardLabel").textContent=t("copy");$("copyAmountLabel").textContent=t("copy");$("instructions").querySelector("span").textContent=t("instructions");$("refreshLabel").textContent=t("refresh");$("foot").textContent=t("foot");$("cardFooter").textContent=t("cardFooter");$("langToggle").textContent=language==="fa"?"EN":"فا";
    if(lastInvoice) render(lastInvoice);
  }
  function statusMessage(state,delivery){
    if(state==="paid"&&delivery==="sent")return t("sent");
    const map={pending:"pending",paid:"paid",review:"review",expired:"expired",cancelled:"cancelled",unavailable:"unavailable",not_found:"notFound"};
    return t(map[state]||"unavailable");
  }
  function render(data){
    lastInvoice=data;
    $("loading").classList.add("hidden");
    $("payment").classList.toggle("hidden",!data.payment_available);
    $("status").classList.remove("hidden","paid","error","pending","warning");
    const holderName=String(data.card_holder_name||"").trim();
    $("status").textContent=statusMessage(data.status,data.gram_delivery_status);
    if(data.status==="pending"){
      if(holderName)$("status").classList.add("pending");
      else{$("status").textContent=t("holderMissingWarning");$("status").classList.add("warning");}
    }
    if(data.status==="paid"&&data.gram_delivery_status==="sent"&&data.payout_tx_hash){$("status").textContent+=" · TON TX: "+data.payout_tx_hash;}
    if(data.status==="paid") $("status").classList.add("paid");
    if(["review","expired","cancelled","unavailable","not_found"].includes(data.status)) $("status").classList.add("error");
    if(data.payment_available){
      $("orderAmount").textContent=format(data.amount_toman);
      $("cardNumber").textContent=data.card_number||"—";
      $("cardHolderName").textContent=holderName||t("holderMissing");
      $("cardHolderName").classList.toggle("missing",!holderName);
      $("exactAmount").textContent=format(data.final_amount_irr);
      const merchantName=String(data.merchant_name||"").trim();
      $("merchant").querySelector("span").textContent=merchantName;
      $("merchant").classList.toggle("hidden",!merchantName);
      $("refresh").classList.remove("hidden");
    }else{
      $("refresh").classList.toggle("hidden",!["paid","review","expired","cancelled"].includes(data.status));
    }
  }
  async function load(){
    if(!token){render({status:"not_found",payment_available:false});return;}
    $("refresh").disabled=true;
    try{
      const response=await fetch("/api/v1/public/invoices/"+token,{cache:"no-store"});
      const data=await response.json();
      if(!response.ok||!data.ok){render({status:response.status===404?"not_found":"unavailable",payment_available:false});return;}
      render(data.invoice);
    }catch(e){render({status:"unavailable",payment_available:false});}
    finally{$("refresh").disabled=false;}
  }
  async function copy(value){
    try{await navigator.clipboard.writeText(String(value));$("status").textContent=t("copyDone");}
    catch(e){const field=document.createElement("textarea");field.value=String(value);document.body.append(field);field.select();document.execCommand("copy");field.remove();$("status").textContent=t("copyDone");}
  }
  $("langToggle").addEventListener("click",()=>{language=language==="fa"?"en":"fa";applyLanguage();});
  $("refresh").addEventListener("click",load);
  $("copyCard").addEventListener("click",()=>lastInvoice&&copy(lastInvoice.card_number));
  $("copyAmount").addEventListener("click",()=>lastInvoice&&copy(lastInvoice.final_amount_irr));
  applyLanguage();load();
})();
</script>
</body>
</html>`;
