# دليل بناء ملف APK وتثبيته على هواتف Android (Capacitor Ready)

تم تضمين **غلاف Capacitor (`android/`)** جاهزاً ومهيأً بالكامل داخل ملف المشروع (`com.alnaggarmetal.calculator`)، مع دعم حفظ ومشاركة ملفات **DXF وPDF وExcel والنسخ الاحتياطي** مباشرة على الهاتف عبر `@capacitor/filesystem` و`@capacitor/share`.

---

## الطريقة السريعة (فتح مشروع Android مباشرة في Android Studio)

> المتطلبات على جهاز الكمبيوتر: **Android Studio** (مع Android SDK وJava JDK 17+)، ويفضل **Node.js (v20 أو v22)**.

### الخيار A: إذا أردت التعديل على الكود ثم المزامنة
1. فك ضغط ملف `al-naggar-metal-calculator-source.zip`.
2. افتح موجه الأوامر (CMD / Terminal) داخل المجلد الرئيسي ونفّذ:
   ```bash
   npm install
   npm run cap:sync
   ```
3. افتح مجلد `android` في Android Studio:
   ```bash
   npm run cap:open
   ```
   *(أو افتح **Android Studio** واختر **Open** ثم حدد مجلد `android` الموجود داخل المشروع مباشرةً، فملفات الويب المبنية منسوخة مسبقاً بداخله في `android/app/src/main/assets/public`)*.

---

## استخراج ملف APK موقّع وقابل للتثبيت على جميع الهواتف
1. انتظر حتى ينتهي **Gradle Sync** داخل Android Studio.
2. من القائمة العلوية اختر:
   **Build ← Generate Signed Bundle / APK ← APK**
3. اضغط **Create new...** لإنشاء مفتاح توقيع (`keystore.jks`) أو اختر مفتاحك الحالي، ثم **Next**.
4. اختر وضع **release** وتأكد من تفعيل التوقيع (**V1 + V2**)، ثم اضغط **Create / Finish**.
5. سينتج ملف الـ APK النهائي في المسار:
   `android/app/release/app-release.apk`

---

## تثبيت واختبار الـ APK على هاتف Android
1. انقل `app-release.apk` إلى الهاتف (USB أو واتساب/تليجرام) واضغط عليه للتثبيت، أو ثبّته عبر ADB:
   ```bash
   adb install -r android/app/release/app-release.apk
   ```
2. افتح التطبيق وجرّب الحسابات، الرسم 2D/3D، وتصدير DXF وPDF وExcel.
