import re,sys
src=open('../../../index.html',encoding='utf-8').read()
head=src[:src.index('<main')]; foot=src[src.index('</main>')+7:]
foot=foot[:foot.index('<script')]+'</body></html>'
head=head.replace('<head>','<head>\n<base href="../../../">',1).replace('</head>','<link rel="stylesheet" href="qa/payments/mockups/pricing.css">\n<style>.mock{position:fixed;top:0;right:0;z-index:50;background:#101d42;color:#fff;font:700 11px/1 sans-serif;padding:5px 9px;border-bottom-left-radius:8px;opacity:.0}</style></head>',1)
head=re.sub(r'<link rel="preload"[^>]*>','',head)
def svg(p): return f'<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">{p}</svg>'
CHECK=svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'); CROSS=svg('<path d="M6 6l12 12M18 6L6 18"/>')
LOCK=svg('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>')
SHIELD=svg('<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.500-7-10V6z"/><path d="M9 12l2 2 4-4"/>')
CLOCK=svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>')
INFO=svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>')
SPIN=svg('<path d="M12 3a9 9 0 109 9"/>').replace('class="icon"','class="icon spin"')
def page(name,body,logged=False,active='tests'):
    h=head
    if logged: h=h.replace('<div id="signedOut">','<div id="signedOut" class="hidden">').replace('<div id="signedIn" class="hidden">','<div id="signedIn">')
    open(name,'w',encoding='utf-8').write(h+f'<main class="wrap" id="main">{body}</main>'+foot)

plans=f'''<section class="page active"><div>
<h2 style="color:#fff">Online tests. Pay only when you take them.</h2>
<p class="sectionLead">Pick a day pass for a single day of tests, or a monthly pass if you practise every day.</p>
<div class="plans">
 <article class="plan"><div class="planName">Day pass</div>
  <div class="price"><strong>₹19</strong><span>for one day</span></div>
  <p class="planWhen">Valid until <b>12:00 AM tonight</b>. Buy at 8:40 PM and it runs until midnight.</p>
  <ul class="ticks"><li>{CHECK}<span>Every online test for your track</span></li><li>{CHECK}<span>Starts the moment your payment succeeds</span></li><li>{CHECK}<span>No account changes, no auto-renew</span></li></ul>
  <button class="outline" type="button">Buy day pass for ₹19</button></article>
 <article class="plan best"><span class="planBadge">Best for daily practice</span><div class="planName">Monthly pass</div>
  <div class="price"><strong>₹99</strong><span>for 30 days</span></div>
  <p class="planWhen">Valid for <b>30 days from the time you buy</b>. That works out to ₹3.30 a day.</p>
  <ul class="ticks"><li>{CHECK}<span>Every online test for your track</span></li><li>{CHECK}<span>Starts the moment your payment succeeds</span></li><li>{CHECK}<span>Renew early and the new 30 days start when this pass ends</span></li></ul>
  <button class="gold" type="button">Buy monthly pass for ₹99</button></article>
</div>
<div class="freeNote">{INFO}<span><b>Practice questions and study materials stay free.</b> A pass is only needed for online tests.</span></div>
<p class="secure">{SHIELD}<span>Payments are handled securely by Razorpay. RIGHT MARK never sees your card or UPI details.</span></p>
</div></section>'''
page('pricing.html',plans)

def exam(t,meta): return f'<div class="examCard locked"><strong>{t}</strong><p class="examMeta">{meta}</p><p class="lockLine">{LOCK}<span>Pass needed to start</span></p></div>'
tests=f'''<section class="page active"><div><h2>Online tests</h2><div class="panel">
<div class="passBanner"><div><h3>Online tests need a pass</h3><p>Get a day pass for ₹19 or a monthly pass for ₹99. Your tests unlock as soon as the payment goes through.</p></div>
<div class="row"><button class="outline" type="button" style="background:#fff">Day pass · ₹19</button><button class="primary" type="button">Monthly pass · ₹99</button></div></div>
{exam('Indian Polity: Test 1','30 questions · 30 minutes')}{exam('Indian Polity: Test 2','30 questions · 30 minutes')}{exam('Indian Geography: Test 1','25 questions · 25 minutes')}
</div></div></section>'''
page('tests-locked.html',tests,logged=True)

def dash(card): return f'''<section class="page active"><div><h2>My Dashboard</h2><div class="panel">
<div class="profileIntro"><div class="head">Account information</div>
<p><b>Name</b> <span>Stu</span></p><p><b>Username</b> <span>stu_10b</span></p><p><b>Learning track</b> <span>Competitive exams</span></p></div>{card}
<div class="dashboardStats" style="margin-top:18px"><div class="stat"><span class="statLabel">Exam attempts</span></div></div>
</div></div></section>'''
act=f'''<div class="passCard"><div class="passHead"><div class="planName">Online test pass</div><span class="pill">{CHECK}Active</span></div>
<div class="passUntil">Until 12:00 AM, 1 Jan</div><div class="bar" role="progressbar" aria-valuenow="45" aria-valuemin="0" aria-valuemax="100" aria-label="Time used"><i style="width:45%"></i></div>
<p class="passMeta">Day pass · 3 h 20 min left. Buy a monthly pass any time to keep going tomorrow.</p>
<div class="passActions"><button class="primary" type="button">Go to online tests</button><button class="outline" type="button">Buy monthly pass · ₹99</button></div></div>'''
none=f'''<div class="passCard none"><div class="passHead"><div class="planName">Online test pass</div><span class="pill off">{LOCK}No active pass</span></div>
<p class="passMeta">You can still use practice questions and study materials for free. Online tests need a pass.</p>
<div class="passActions"><button class="outline" type="button">Day pass · ₹19</button><button class="primary" type="button">Monthly pass · ₹99</button></div></div>'''
page('dashboard-active.html',dash(act),logged=True); page('dashboard-none.html',dash(none),logged=True)

done=f'''<section class="page active"><div><h2>Payment</h2><div class="panel"><div class="statusPanel"><div class="big">{CHECK}</div><h3>Payment received</h3>
<p>Your pass is active. Good luck with your tests!</p>
<div class="receipt"><div><span>Plan</span><b>Monthly pass</b></div><div><span>Amount</span><b>₹99</b></div><div><span>Valid until</span><b>30 Jan 2027, 8:40 PM</b></div><div><span>Payment ID</span><b>pay_XXXXXXXX</b></div></div>
<button class="primary" type="button" style="width:100%">Go to online tests</button></div></div></div></section>'''
wait=f'''<section class="page active"><div><h2>Payment</h2><div class="panel"><div class="statusPanel"><div class="big wait">{SPIN}</div><h3>Confirming your payment…</h3>
<p>Please keep this page open. This usually takes a few seconds. If money was taken, your pass will switch on automatically even if you close it.</p></div></div></div></section>'''
page('payment-done.html',done,logged=True); page('payment-wait.html',wait,logged=True)
print('built')
