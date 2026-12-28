// SPDX-License-Identifier: GPL-3.0-only
import {bank, control, menu, time, tone} from '../performance/banks.mjs';

const ratioList=['0.5','1','1.414','1.5','2','2.5','3','3.5','4','5','6','7','8','10','12','16'];
const op=(n,ratio,level,fall,sustain)=>[
  menu('ratio'+n, 'Частота '+n,ratio,ratioList),
  control('fine'+n, 'Строй '+n,.5,{unit:'ct',plainRange:[-50,50]}),
  control('amp'+n, 'Уровень '+n,level),
  {...time('fall'+n,fall), label:'Спад '+n},
  control('hold'+n, 'Остаток '+n,sustain)
];
const fm4=bank('fm4','FM-4',[
  menu('algo','Связи','Пары',['Цепь','Пары','Веер','Ромб']),
  control('index','Глубина FM',.42), control('feedback','Обратная связь 4',.15),
  control('velocity','Сила → FM',.63),{...tone,label:'Срез',value:.83},
  control('sub','Саб',.12),
  ...op(1,'1',.91,.78,.94),...op(2,'2',.58,.64,.15),
  ...op(3,'1',.42,.65,.61),...op(4,'3',.48,.5,.13),
],[.04,.74,.74,.49,'0',.81],[
  ['Dead Rail',{algo:'Ромб',ratio2:'1',ratio3:'2',ratio4:'3',amp3:.45,feedback:.31,
    hold2:.45,hold3:.28,fall2:.71,fall3:.6,index:.35,tone:.64,sub:.22,release:.32}],
  ['Dry Tines',{ratio3:'2',ratio4:'7',amp2:.43,amp3:.24,amp4:.51,hold2:.04,hold3:.06,
    fine3:.56,index:.27,attack:.09,release:.58,decay:.83,sustain:.18}],
  ['Iron Jaw',{algo:'Цепь',ratio2:'1',ratio3:'2',ratio4:'1',amp3:.86,amp4:.69,hold2:.65,
    hold3:.56,hold4:.19,feedback:.47,sub:.33,tone:.54,index:.37,release:.29,octave:'-1'}],
  ['Silt',{ratio2:'1',ratio3:'0.5',ratio4:'1',hold2:.62,amp3:.62,hold3:.94,hold4:.21,
    feedback:.08,index:.21,tone:.47,attack:0,release:.4,octave:'-1'}],
  ['Wire Bell',{algo:'Веер',ratio2:'3.5',ratio3:'1.414',ratio4:'7',amp2:.31,amp4:.28,sub:0,
    hold2:.02,hold3:.06,hold4:0,fall3:.78,tone:.95,release:.83,sustain:.05,decay:.88}],
  ['Glass Motor',{algo:'Пары',ratio2:'4',ratio3:'2',ratio4:'6',amp2:.4,amp3:.6,
    fine3:.59,hold3:.73,feedback:.09,hold4:.41,hold2:.42,index:.24,sub:0,tone:.78,release:.52}],
  ['Reactor',{algo:'Ромб',ratio2:'1',ratio3:'1.5',ratio4:'0.5',amp2:.63,hold2:.92,
    hold3:.52,hold4:.86,fine4:.56,index:.37,feedback:.64,sub:.4,tone:.58,velocity:.2,octave:'-1'}],
  ['Soft Alloy',{algo:'Веер',ratio2:'1',ratio3:'3',ratio4:'5',fine2:.46,fine3:.59,hold2:.83,
    hold3:.52,hold4:.43,attack:.61,release:.77,tone:.58,index:.19,sub:0}],
  ['Ratchet',{algo:'Цепь',ratio2:'1.5',ratio3:'5',ratio4:'7',amp2:.8,hold2:0,fall2:.48,
    feedback:.55,index:.35,tone:.75,sub:.1,decay:.59,sustain:.02,release:.38}],
  ['Copper Reed',{algo:'Веер',ratio2:'2',ratio3:'4',ratio4:'6',amp2:.41,amp3:.29,amp4:.21,
    hold2:.85,hold3:.75,hold4:.55,index:.31,sub:0,tone:.74,attack:.38,release:.55}]
]);

const prism=bank('prism','Prism',[
  menu('table','Таблица','Спектр',['Спектр','Полость','Гласные','Гребёнка']),
  control('position','Волна',.4),{...tone,label:'Срез',value:.66},control('res','Резонанс',.27),
  control('contour','Огиб. → волна',.68,{unit:'%',plainRange:[-100,100]}),
  control('sweep','Размах LFO',.24),
  menu('speed','Цикл LFO','1/2',['1/16','1/8','1/4','1/2','1 такт','2 такта','4 такта']),
  control('detune','Разброс',.29,{unit:'ct',plainRange:[0,36]}),
  control('width','Ширина',.65),control('sub','Саб',.15),control('drive','Перегруз',.22)
],[.15,.71,.71,.61,'0',.78],[
  ['Refraction',{table:'Гласные',position:.29,contour:.74,sweep:.29,detune:.22,
    sub:.11,tone:.79,drive:.17,release:.56}],
  ['Low Orbit',{table:'Полость',position:.58,detune:.42,sub:.52,width:.42,
    drive:.54,tone:.48,sweep:.13,speed:'1 такт',release:.39,octave:'-1'}],
  ['Acid Rain',{table:'Спектр',position:.3,contour:.99,detune:.06,width:.15,sub:.23,
    tone:.44,res:.71,drive:.64,sweep:.05,attack:.02,decay:.6,sustain:.15,release:.31}],
  ['Twin Blades',{position:.67,detune:.37,width:.68,sweep:.14,contour:.73,sub:.24,
    drive:.58,tone:.71,res:.17,attack:.02,release:.35,sustain:.78}],
  ['Ice Halo',{table:'Гребёнка',position:.43,contour:.42,detune:.33,width:.89,sub:0,
    tone:.83,sweep:.56,speed:'2 такта',attack:.67,release:.84,drive:.02}],
  ['Velvet',{table:'Полость',position:.34,contour:.62,detune:.21,width:.94,sub:0,
    tone:.51,sweep:.3,speed:'1 такт',attack:.61,release:.76,drive:.12}],
  ['Broken Dial',{table:'Гребёнка',position:.58,contour:.29,detune:.07,width:.23,sub:.15,
    tone:.69,sweep:.71,speed:'1/8',drive:.3,attack:.04,release:.39}],
  ['Refract Bass',{table:'Гласные',position:.37,contour:.69,sweep:.63,speed:'1/4',sub:.59,
    detune:.27,width:.38,tone:.57,drive:.6,octave:'-1',attack:.02,release:.31}],
  ['Hollow Pluck',{table:'Полость',position:.2,contour:1,sweep:0,detune:.19,sub:0,
    tone:.7,drive:.14,attack:.05,decay:.73,sustain:0,release:.49}],
  ['Slow Glass',{table:'Гласные',position:.67,contour:.21,detune:.38,width:.89,sub:.04,
    tone:.72,sweep:.53,speed:'4 такта',attack:.73,release:.9,drive:.04}]
]);
const steel=bank('steel','Steel',[
  control('mute','Глушение',.08),control('auto','Авто по длине',.85),
  control('tone','Яркость',.69),control('body','Корпус',.33),
  control('pick','Место удара',.33),control('pickup','Датчик',.4),
  control('hard','Медиатор',.68),control('ring','Звон',.55),
  control('scatter','Разброс',.45),control('double','Дубль',.42)
],[.014,.68,.81,.34,'0',.84],[
  ['Bridge',{pick:.16,pickup:.25,body:.24,tone:.84,hard:.84}],
  ['Palm Cut',{mute:.49,auto:.8,ring:.46,attack:0,release:.27,body:.47,tone:.72}],
  ['Neck Glass',{pick:.48,pickup:.83,auto:.4,tone:.71,body:.32,ring:.77,hard:.54,release:.47}],
  ['Dry Funk',{pick:.22,pickup:.53,hard:.94,ring:.42,mute:.22,auto:1,release:.21,sustain:.53}],
  ['Wide Lead',{double:.73,pick:.35,pickup:.46,auto:.06,tone:.61,body:.4,ring:.9,scatter:.76,release:.5}],
  ['Picked Bass',{body:.64,double:0,pick:.26,pickup:.52,hard:.94,ring:.78,auto:.57,release:.29,tone:.62}],
  ['Finger Bass',{body:.89,double:0,pick:.55,pickup:.7,hard:.3,ring:.76,auto:.23,release:.36,tone:.36}],
  ['Dead String',{body:.42,hard:1,pick:.12,pickup:.22,mute:.84,auto:.6,tone:.38,release:.25}]
]);
const acid=bank('acid','303',[
  control('tone','Срез',.39),control('resonance','Резонанс',.84),
  control('sweep','Огиб. фильтра',.68),control('fall','Спад фильтра',.45,{unit:'ms',plainRange:[48,672],plainCurve:'exponential'}),
  control('accent','Акцент',.85),control('glide','Слайд',.51,{unit:'ms',plainRange:[3,114],plainCurve:'quadratic'}),
  control('shape','Пила → пульс',0),control('drive','Перегруз',.18)
],[.018,.62,.91,.34,'0',.82],[
  ['Lime',{tone:.37,resonance:.83,sweep:.73}],
  ['Pulse',{shape:.97,tone:.31,fall:.62,resonance:.68,drive:.5}],
  ['Rubber',{glide:.73,fall:.36,tone:.43,resonance:.88,sweep:.49}],
  ['Underpass',{tone:.22,sweep:.56,shape:.4,drive:.28,resonance:.42,fall:.7}],
  ['Siren',{tone:.56,resonance:.96,drive:.6,fall:.31,sweep:.74}],
  ['Copper',{shape:.74,tone:.47,resonance:.78,accent:.96,drive:.71,fall:.56}],
  ['Silver',{tone:.33,resonance:.82,sweep:.72,fall:.42,accent:.86,drive:.05}],
  ['Square Bite',{tone:.36,resonance:.88,shape:1,fall:.31,accent:.99,sweep:.59,drive:.22}],
  ['Warehouse',{tone:.28,resonance:.94,sweep:.83,fall:.45,accent:.96,drive:.66,glide:.42}]
]);
export const studioBanks=[fm4,prism,steel,acid];
