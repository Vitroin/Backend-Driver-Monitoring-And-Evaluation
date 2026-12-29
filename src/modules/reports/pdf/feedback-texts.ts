import type { ReportLanguage } from './driver-report-data';

/** The web app's `feedback.*` translations, for the PDF. Keep them equal. */
export const FEEDBACK_TEXTS: Record<ReportLanguage, Record<string, string>> = {
  en: {
    'feedback.strength.excellentScore': 'Excellent overall score — a safe, controlled drive.',
    'feedback.strength.smoothBraking': 'Smooth, well-planned braking throughout.',
    'feedback.strength.smoothAcceleration': 'Gentle, progressive acceleration.',
    'feedback.strength.speedDiscipline': 'You stayed within the speed limit.',
    'feedback.strength.safeDistance': 'You kept a safe distance from the vehicle ahead.',
    'feedback.strength.steadySteering': 'Steady, precise steering in the corners.',
    'feedback.strength.fullAttention': 'Eyes on the road and no phone use — full attention.',
    'feedback.improve.correlated':
      '{count} risky action(s) happened while you were distracted or tired — these cost 1.5× the points.',
    'feedback.improve.HARSH_ACCELERATION':
      'Accelerate more gently: {count} harsh acceleration(s) cost {points} points.',
    'feedback.improve.HARSH_BRAKING':
      'Brake earlier and more gradually: {count} harsh braking event(s) cost {points} points.',
    'feedback.improve.SPEEDING': 'Watch your speed: {count} speeding episode(s) cost {points} points.',
    'feedback.improve.POOR_LATERAL_CONTROL': 'Smooth your steering in corners: {count} event(s) cost {points} points.',
    'feedback.improve.UNSAFE_HEADWAY': 'Leave more space ahead: {count} close-following event(s) cost {points} points.',
    'feedback.improve.DISTRACTION': 'Keep your eyes forward: {count} distraction(s) cost {points} points.',
    'feedback.improve.PHONE_USAGE':
      'Put the phone away while driving: {count} phone-use event(s) cost {points} points.',
    'feedback.improve.DROWSINESS': 'Signs of drowsiness were detected {count} time(s). Rest before driving.',
    'feedback.improve.EYE_CLOSURE': 'Your eyes closed while driving {count} time(s). Stop and rest if you feel tired.',
    'feedback.recommend.keepGoing': 'Great progress — this trip is {delta} points above your recent average.',
    'feedback.recommend.HARSH_ACCELERATION':
      'Harsh acceleration appeared in {trips} of your last {total} trips. Practise progressive throttle.',
    'feedback.recommend.HARSH_BRAKING':
      'Harsh braking appeared in {trips} of your last {total} trips. Look further ahead to anticipate stops.',
    'feedback.recommend.SPEEDING':
      'Speeding appeared in {trips} of your last {total} trips. Check the speedometer on straights.',
    'feedback.recommend.POOR_LATERAL_CONTROL':
      'Lateral-control issues appeared in {trips} of your last {total} trips. Practise smooth cornering lines.',
    'feedback.recommend.UNSAFE_HEADWAY':
      'Close following appeared in {trips} of your last {total} trips. Use the 3-second rule.',
    'feedback.recommend.DISTRACTION':
      'Distraction appeared in {trips} of your last {total} trips. Settle everything before you start.',
    'feedback.recommend.PHONE_USAGE':
      'Phone use appeared in {trips} of your last {total} trips. Enable do-not-disturb before driving.',
    'feedback.recommend.DROWSINESS':
      'Drowsiness appeared in {trips} of your last {total} trips. Schedule sessions when you are well rested.',
    'feedback.recommend.EYE_CLOSURE':
      'Eye closure appeared in {trips} of your last {total} trips. Please talk to your instructor.',
  },
  ar: {
    'feedback.strength.excellentScore': 'درجة إجمالية ممتازة — قيادة آمنة ومنضبطة.',
    'feedback.strength.smoothBraking': 'فرملة سلسة ومخطط لها طوال الرحلة.',
    'feedback.strength.smoothAcceleration': 'تسارع هادئ وتدريجي.',
    'feedback.strength.speedDiscipline': 'التزمت بالحد الأقصى للسرعة.',
    'feedback.strength.safeDistance': 'حافظت على مسافة أمان كافية من المركبة الأمامية.',
    'feedback.strength.steadySteering': 'توجيه ثابت ودقيق في المنعطفات.',
    'feedback.strength.fullAttention': 'عيناك على الطريق ولا استخدام للهاتف — انتباه كامل.',
    'feedback.improve.correlated': 'وقع {count} تصرف خطر أثناء تشتتك أو تعبك — وهذه تُحتسب بضعف ونصف النقاط.',
    'feedback.improve.HARSH_ACCELERATION': 'تسارع بلطف أكبر: كلّفك {count} تسارع حاد {points} نقطة.',
    'feedback.improve.HARSH_BRAKING': 'افرمل مبكرًا وبشكل تدريجي: كلّفتك {count} فرملة حادة {points} نقطة.',
    'feedback.improve.SPEEDING': 'انتبه لسرعتك: كلّفك {count} تجاوز للسرعة {points} نقطة.',
    'feedback.improve.POOR_LATERAL_CONTROL': 'اجعل توجيهك أنعم في المنعطفات: كلّفك {count} حدث {points} نقطة.',
    'feedback.improve.UNSAFE_HEADWAY': 'اترك مسافة أكبر أمامك: كلّفك {count} اقتراب زائد {points} نقطة.',
    'feedback.improve.DISTRACTION': 'أبقِ نظرك إلى الأمام: كلّفك {count} تشتت {points} نقطة.',
    'feedback.improve.PHONE_USAGE': 'ابتعد عن الهاتف أثناء القيادة: كلّفك {count} استخدام للهاتف {points} نقطة.',
    'feedback.improve.DROWSINESS': 'رُصدت علامات نعاس {count} مرة. خذ قسطًا من الراحة قبل القيادة.',
    'feedback.improve.EYE_CLOSURE': 'أُغلقت عيناك أثناء القيادة {count} مرة. توقف واسترح إذا شعرت بالتعب.',
    'feedback.recommend.keepGoing': 'تقدّم رائع — هذه الرحلة أعلى من متوسطك الأخير بـ {delta} نقطة.',
    'feedback.recommend.HARSH_ACCELERATION':
      'ظهر التسارع الحاد في {trips} من آخر {total} رحلات. تدرّب على الضغط التدريجي على دواسة الوقود.',
    'feedback.recommend.HARSH_BRAKING':
      'ظهرت الفرملة الحادة في {trips} من آخر {total} رحلات. انظر أبعد لتتوقع التوقفات.',
    'feedback.recommend.SPEEDING':
      'ظهر تجاوز السرعة في {trips} من آخر {total} رحلات. راقب عدّاد السرعة في المسافات المستقيمة.',
    'feedback.recommend.POOR_LATERAL_CONTROL':
      'ظهرت مشكلات التحكم الجانبي في {trips} من آخر {total} رحلات. تدرّب على خطوط انعطاف سلسة.',
    'feedback.recommend.UNSAFE_HEADWAY':
      'ظهر الاقتراب الزائد في {trips} من آخر {total} رحلات. طبّق قاعدة الثواني الثلاث.',
    'feedback.recommend.DISTRACTION': 'ظهر التشتت في {trips} من آخر {total} رحلات. رتّب كل شيء قبل الانطلاق.',
    'feedback.recommend.PHONE_USAGE':
      'ظهر استخدام الهاتف في {trips} من آخر {total} رحلات. فعّل وضع «عدم الإزعاج» قبل القيادة.',
    'feedback.recommend.DROWSINESS':
      'ظهر النعاس في {trips} من آخر {total} رحلات. حدّد مواعيد التدريب وأنت في كامل راحتك.',
    'feedback.recommend.EYE_CLOSURE': 'ظهر إغلاق العينين في {trips} من آخر {total} رحلات. يُرجى التحدث إلى مدرّبك.',
  },
};
