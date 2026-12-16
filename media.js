// Фото: Wikimedia Commons, открытые лицензии. Видео открываются на YouTube.
const BY3 = ['CC BY-SA 3.0', 'https://creativecommons.org/licenses/by-sa/3.0/'], BY4 = ['CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/'];
const photo = (file, author, lic, page) => ({ src: `./photos/${file}.jpg`, author, lic: lic[0], licUrl: lic[1], page: 'https://commons.wikimedia.org/wiki/File:' + page });
const pecdeck = photo('pecdeck', 'Aliva Sahoo', BY4, 'Pec_deck_Fly.jpg');
const TT = 'Твой тренер';
const media = {
  bench: { photo: photo('bench', 'GeorgeStepanek', BY3, 'SmithMachineBenchPress.JPG'), yt: '5AiX73QE0ZQ', by: TT, tip: 'В ролике широкий хват. Бери средний, чуть шире плеч.' },
  incline: { photo: photo('incline', 'Aliva Sahoo', BY4, 'Bench_press_Machine.jpg'), yt: '17_r46dtxkY', by: TT },
  fly: { photo: pecdeck, yt: 'eOxRFx8LBng', by: TT },
  press: { photo: photo('press', 'Aliva Sahoo', BY4, 'Chest_Incline.jpg'), yt: 'QJU4r965EuU', by: TT },
  shoulder: { photo: photo('shoulder', 'GeorgeStepanek', BY3, 'ShoulderPressMachineExercise.JPG'), yt: 'X4XraPxdpHg', by: TT },
  rear: { photo: pecdeck, yt: 'riZefHfau5k', by: TT, tip: 'Часто это тот же тренажёр, что и для сведения, только садишься лицом к спинке.' },
  pulldown: { photo: photo('pulldown', 'GeorgeStepanek', BY3, 'PulldownMachineExercise.JPG'), yt: '9e77z6YzBx0', by: TT, tip: 'В ролике и на фото держатся за ручку. Ты вместо неё цепляй манжету выше локтя.' },
  pushdown: { photo: photo('pushdown', 'GeorgeStepanek', BY3, 'CableMachinePushdown.JPG'), yt: 'tEYXbQdAvN4', by: TT, tip: 'В ролике и на фото держатся за ручку. Ты вместо неё цепляй манжету на запястье.' },
  lateral: { yt: 'UGWLqExehzY', by: TT },
  row: { yt: '0rjZA6M5fEk', by: TT, tip: 'В ролике тянут за ручки. Ты делай с манжетой выше локтя.' },
  triceps: { yt: 'ZcVPqGfS5iE', by: 'Упражнения для зала' },
  pullover: { yt: 'pl8D87hN7vs', by: 'Charlie Cuthbert (англ.)' }
};
// Один тренажёр в разные дни: общее фото и видео
const same = { pulldown2: 'pulldown', pushdown2: 'pushdown', lateral2: 'lateral', triceps2: 'triceps', pullover2: 'pullover', row2: 'row', rear2: 'rear' };
export const baseId = id => Object.hasOwn(same, id) ? same[id] : id;
export const mediaOf = id => Object.hasOwn(media, baseId(id)) ? media[baseId(id)] : {};
