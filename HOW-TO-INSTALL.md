# تثبيت Gravity Slingshot على الهاتف

## الطريقة الأصح: GitHub يبني لك الـ APK ويستضيف اللعبة (مجاني، بدون أدوات على جهازك)
1. أنشئ حسابًا على github.com ثم مستودعًا جديدًا (New repository) باسم gravity-slingshot.
2. ارفع محتويات هذا المجلد (Add file → Upload files) واضغط Commit.
   تأكد أن مجلد `.github` ارتفع أيضًا (إن كان مخفيًا في جهازك فاسحبه يدويًا).
3. من Settings → Pages اختر Source = **GitHub Actions**.
4. افتح تبويب **Actions** وانتظر 3–5 دقائق حتى ينجح "Build Gravity Slingshot".
5. **APK:** افتح آخر تشغيل ناجح ونزّل `GravitySlingshot-apk` (ملف zip فيه app-debug.apk)، فكّه وثبّته على أندرويد
   (اسمح بـ"التثبيت من مصادر غير معروفة").
6. **اللعبة كتطبيق ويب:** رابطها `https://<اسمك>.github.io/gravity-slingshot/` — افتحه في Chrome واضغط
   INSTALL ON PHONE فتظهر نافذة التثبيت الرسمية، وتعمل بدون إنترنت.

## بدون GitHub
- ارفع مجلد `www` على https://app.netlify.com/drop للحصول على رابط https فوريًا.
- أو افتح `GravitySlingshot-single.html` في Chrome ثم ⋮ → Add to Home screen.
