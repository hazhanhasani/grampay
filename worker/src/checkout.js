export const CHECKOUT_HTML = String.raw`<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#102f27">
<meta name="robots" content="noindex,nofollow">
<title>پرداخت امن | GRAM PAY</title>
<style>
:root{color-scheme:light;--bg:#f4f6f4;--card:#fff;--ink:#17251f;--muted:#6b7972;--line:#e4eae5;--green:#176b4a;--green-dark:#102f27;--soft:#edf6f0;--gold:#b58c45;--danger:#a53b36}
*{box-sizing:border-box}body{margin:0;min-height:100vh;background:radial-gradient(circle at 85% 0,#e5f1e8 0,transparent 34%),var(--bg);font-family:Tahoma,Arial,sans-serif;color:var(--ink);padding:24px 14px;display:grid;place-items:center}
.shell{width:min(100%,520px)}.brand{display:flex;align-items:center;justify-content:center;gap:10px;margin:0 auto 20px;color:var(--green-dark);font-weight:900;letter-spacing:.08em;font-size:18px}.brand-mark{width:35px;height:35px;border-radius:12px;background:var(--green-dark);color:#fff;display:grid;place-items:center;font-size:17px}
.card{background:var(--card);border:1px solid var(--line);border-radius:22px;padding:22px;box-shadow:0 18px 55px rgba(19,49,34,.08)}.top{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:18px}.eyebrow{font-size:10px;color:var(--muted);font-weight:800;letter-spacing:.08em}.title{font-size:20px;font-weight:900;margin:7px 0 0}.lang{border:1px solid var(--line);border-radius:10px;background:#fff;color:var(--ink);padding:7px 10px;font:inherit;font-size:11px}
.merchant{color:var(--muted);font-size:12px;margin:0 0 16px}.amount{background:var(--green-dark);color:#f3fff7;border-radius:17px;padding:17px;margin-bottom:12px}.amount small{display:block;color:#bdd5c7;font-size:10px;margin-bottom:8px}.amount strong{font-size:26px;letter-spacing:.02em}.amount span{font-size:11px;color:#bdd5c7;margin-inline-start:5px}
.details{display:grid;gap:10px;margin-top:13px}.detail{border:1px solid var(--line);border-radius:14px;padding:13px;min-width:0}.detail-head{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px}.detail-label{font-size:11px;color:var(--muted);font-weight:700}.detail-value{font-size:17px;font-weight:900;direction:ltr;text-align:left;overflow-wrap:anywhere;letter-spacing:.03em}.copy{border:1px solid #dbe8de;background:var(--soft);color:var(--green);padding:7px 10px;border-radius:9px;font:inherit;font-size:10px;font-weight:800;white-space:nowrap}
.instructions{font-size:11px;line-height:2;color:var(--muted);margin:15px 2px 0}.status{border-radius:12px;padding:12px 13px;background:#f3f5f3;color:var(--muted);font-size:12px;line-height:1.9;margin-top:15px}.status.paid{background:var(--soft);color:var(--green)}.status.error{background:#fbefee;color:var(--danger)}
.refresh{width:100%;margin-top:13px;border:0;border-radius:13px;background:var(--green);color:#fff;padding:13px;font:inherit;font-weight:900;font-size:12px}.refresh:disabled{opacity:.55}.foot{text-align:center;color:var(--muted);font-size:10px;margin:16px 0 0}.hidden{display:none!important}
@media(max-width:420px){.card{padding:17px}.amount strong{font-size:22px}.title{font-size:18px}}
</style>
</head>
<body>
<main class="shell">
  <div class="brand"><span class="brand-mark">G</span><span>GRAM PAY</span></div>
  <section class="card">
    <div class="top"><div><div class="eyebrow" id="eyebrow">SECURE PAYMENT</div><h1 class="title" id="title">پرداخت سفارش</h1></div><button class="lang" id="langToggle" type="button">EN</button></div>
    <p class="merchant hidden" id="merchant"></p>
    <div id="loading" class="status">در حال دریافت اطلاعات فاکتور…</div>
    <div id="payment" class="hidden">
      <div class="amount"><small id="orderAmountLabel">مبلغ سفارش</small><strong id="orderAmount">—</strong><span id="tomanUnit">تومان</span></div>
      <div class="details">
        <div class="detail"><div class="detail-head"><span class="detail-label" id="cardLabel">شماره کارت مقصد</span><button class="copy" id="copyCard" type="button">کپی</button></div><div class="detail-value" id="cardNumber">—</div></div>
        <div class="detail"><div class="detail-head"><span class="detail-label" id="exactLabel">مبلغ دقیق واریز</span><button class="copy" id="copyAmount" type="button">کپی</button></div><div class="detail-value" id="exactAmount">—</div></div>
      </div>
      <p class="instructions" id="instructions">از اپلیکیشن بانکی خود، مبلغ دقیق ریالی را به شماره کارت بالا واریز کنید. پس از پرداخت، وضعیت سفارش را از همین صفحه بررسی کنید.</p>
    </div>
    <div class="status hidden" id="status"></div>
    <button class="refresh hidden" id="refresh" type="button">بررسی وضعیت پرداخت</button>
  </section>
  <p class="foot" id="foot">پرداخت و پیگیری سفارش در محیط امن GRAM PAY</p>
</main>
<script>
(()=> {
  const token=(location.pathname.match(/^\/pay\/([a-f0-9]{32})$/i)||[])[1];
  const $=id=>document.getElementById(id);
  let language=(navigator.language||"fa").toLowerCase().startsWith("fa")?"fa":"en";
  let lastInvoice=null;
  const words={
    fa:{eyebrow:"پرداخت امن",title:"پرداخت سفارش",order:"مبلغ سفارش",toman:"تومان",card:"شماره کارت مقصد",exact:"مبلغ دقیق واریز (ریال)",copy:"کپی",instructions:"از اپلیکیشن بانکی خود، مبلغ دقیق ریالی را به شماره کارت بالا واریز کنید. پس از پرداخت، وضعیت سفارش را از همین صفحه بررسی کنید.",refresh:"بررسی وضعیت پرداخت",loading:"در حال دریافت اطلاعات فاکتور…",pending:"فاکتور آماده پرداخت است. لطفاً مبلغ دقیق را واریز کنید.",paid:"پرداخت ریالی تأیید شد؛ انتقال GRAM توسط مدیر در حال انجام است.",sent:"پرداخت و ارسال GRAM با موفقیت ثبت شد.",review:"وضعیت این پرداخت نیازمند بررسی پشتیبانی است.",expired:"مهلت این فاکتور به پایان رسیده است. لطفاً از پذیرنده فاکتور جدید دریافت کنید.",cancelled:"این فاکتور لغو شده است.",unavailable:"اطلاعات پرداخت در حال حاضر در دسترس نیست. با پذیرنده تماس بگیرید.",notFound:"فاکتور پیدا نشد یا لینک آن معتبر نیست.",copyDone:"کپی شد",foot:"پرداخت و پیگیری سفارش در محیط امن GRAM PAY",orderId:"شناسه سفارش"},
    en:{eyebrow:"SECURE PAYMENT",title:"Complete your payment",order:"Order amount",toman:"Toman",card:"Recipient card number",exact:"Exact transfer amount (IRR)",copy:"Copy",instructions:"Transfer the exact rial amount to the card above using your banking app. Return to this page to check the payment status.",refresh:"Check payment status",loading:"Loading invoice details…",pending:"Your invoice is ready. Please transfer the exact amount shown.",paid:"Your fiat payment is confirmed; GRAM is awaiting manual transfer by the operator.",sent:"Your payment and GRAM transfer have both been recorded.",review:"This payment requires a support review.",expired:"This invoice has expired. Please ask the merchant for a new invoice.",cancelled:"This invoice has been cancelled.",unavailable:"Payment details are currently unavailable. Contact the merchant.",notFound:"Invoice not found or the link is invalid.",copyDone:"Copied",foot:"Secure payment and order tracking by GRAM PAY",orderId:"Order ID"}
  };
  function t(key){return words[language][key]||key;}
  function format(value){return new Intl.NumberFormat(language==="fa"?"fa-IR":"en-US").format(Number(value||0));}
  function applyLanguage(){
    document.documentElement.lang=language;document.documentElement.dir=language==="fa"?"rtl":"ltr";
    $("eyebrow").textContent=t("eyebrow");$("title").textContent=t("title");$("orderAmountLabel").textContent=t("order");$("tomanUnit").textContent=t("toman");$("cardLabel").textContent=t("card");$("exactLabel").textContent=t("exact");$("copyCard").textContent=t("copy");$("copyAmount").textContent=t("copy");$("instructions").textContent=t("instructions");$("refresh").textContent=t("refresh");$("foot").textContent=t("foot");$("langToggle").textContent=language==="fa"?"EN":"فا";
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
    $("status").classList.remove("hidden","paid","error");
    $("status").textContent=statusMessage(data.status,data.gram_delivery_status);
    if(data.status==="paid"&&data.gram_delivery_status==="sent"&&data.payout_tx_hash){$("status").textContent+=" · TON TX: "+data.payout_tx_hash;}
    if(data.status==="paid") $("status").classList.add("paid");
    if(["review","expired","cancelled","unavailable","not_found"].includes(data.status)) $("status").classList.add("error");
    if(data.payment_available){
      $("orderAmount").textContent=format(data.amount_toman);
      $("cardNumber").textContent=data.card_number||"—";
      $("exactAmount").textContent=format(data.final_amount_irr);
      $("merchant").textContent=data.merchant_name||"";
      $("merchant").classList.toggle("hidden",!data.merchant_name);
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
