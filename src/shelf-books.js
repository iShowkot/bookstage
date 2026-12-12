// The neighbours on the bookshelf: well-known books in English, Bengali,
// Hindi and Japanese, mixed on one shelf the way a real reader's shelf is. Only the title and author are used, set in our
// own plain spine design; no publisher's cover is reproduced.
export const SHELF_BOOKS = {
  ja: [
    ['吾輩は猫である', '夏目漱石'], ['こころ', '夏目漱石'], ['羅生門', '芥川龍之介'], ['雪国', '川端康成'],
    ['人間失格', '太宰治'], ['銀河鉄道の夜', '宮沢賢治'], ['坊っちゃん', '夏目漱石'], ['舞姫', '森鷗外'],
    ['たけくらべ', '樋口一葉'], ['細雪', '谷崎潤一郎'], ['斜陽', '太宰治'], ['山月記', '中島敦'],
    ['伊豆の踊子', '川端康成'], ['走れメロス', '太宰治'], ['蜘蛛の糸', '芥川龍之介'], ['草枕', '夏目漱石'],
  ],
  en: [
    ['Pride and Prejudice', 'Jane Austen'], ['Moby-Dick', 'Herman Melville'], ['Jane Eyre', 'Charlotte Brontë'], ['Great Expectations', 'Charles Dickens'],
    ['Wuthering Heights', 'Emily Brontë'], ['Frankenstein', 'Mary Shelley'], ['Middlemarch', 'George Eliot'], ['Dracula', 'Bram Stoker'],
    ['Hamlet', 'William Shakespeare'], ['Walden', 'Henry David Thoreau'], ['Leaves of Grass', 'Walt Whitman'], ['Little Women', 'Louisa May Alcott'],
    ['The Odyssey', 'Homer'], ['Don Quixote', 'Cervantes'], ['War and Peace', 'Leo Tolstoy'], ['Crime and Punishment', 'Fyodor Dostoevsky'],
    ['Les Misérables', 'Victor Hugo'], ['Ulysses', 'James Joyce'], ['The Great Gatsby', 'F. Scott Fitzgerald'], ['Mrs Dalloway', 'Virginia Woolf'],
    ['Heart of Darkness', 'Joseph Conrad'], ['Treasure Island', 'R. L. Stevenson'], ["Gulliver's Travels", 'Jonathan Swift'], ['Robinson Crusoe', 'Daniel Defoe'],
    ['A Tale of Two Cities', 'Charles Dickens'], ['Anna Karenina', 'Leo Tolstoy'], ['Emma', 'Jane Austen'], ['Paradise Lost', 'John Milton'],
    ['Dubliners', 'James Joyce'], ['The Iliad', 'Homer'], ['Oliver Twist', 'Charles Dickens'], ['Persuasion', 'Jane Austen'],
  ],
  bn: [
    ['গীতাঞ্জলি', 'রবীন্দ্রনাথ ঠাকুর'], ['পথের পাঁচালী', 'বিভূতিভূষণ বন্দ্যোপাধ্যায়'], ['দেবদাস', 'শরৎচন্দ্র চট্টোপাধ্যায়'], ['অগ্নিবীণা', 'কাজী নজরুল ইসলাম'],
    ['পদ্মানদীর মাঝি', 'মানিক বন্দ্যোপাধ্যায়'], ['রূপসী বাংলা', 'জীবনানন্দ দাশ'], ['আনন্দমঠ', 'বঙ্কিমচন্দ্র চট্টোপাধ্যায়'], ['শেষের কবিতা', 'রবীন্দ্রনাথ ঠাকুর'],
    ['নকশী কাঁথার মাঠ', 'জসীমউদ্‌দীন'], ['লালসালু', 'সৈয়দ ওয়ালীউল্লাহ'], ['হাজার বছর ধরে', 'জহির রায়হান'], ['শ্রীকান্ত', 'শরৎচন্দ্র চট্টোপাধ্যায়'],
    ['গোরা', 'রবীন্দ্রনাথ ঠাকুর'], ['আরণ্যক', 'বিভূতিভূষণ বন্দ্যোপাধ্যায়'], ['বিষাদ-সিন্ধু', 'মীর মশাররফ হোসেন'], ['মেঘনাদবধ কাব্য', 'মাইকেল মধুসূদন দত্ত'],
    ['সুলতানার স্বপ্ন', 'বেগম রোকেয়া'], ['বনলতা সেন', 'জীবনানন্দ দাশ'], ['তিতাস একটি নদীর নাম', 'অদ্বৈত মল্লবর্মণ'], ['সঞ্চিতা', 'কাজী নজরুল ইসলাম'],
    ['গল্পগুচ্ছ', 'রবীন্দ্রনাথ ঠাকুর'], ['কপালকুণ্ডলা', 'বঙ্কিমচন্দ্র চট্টোপাধ্যায়'], ['পুতুলনাচের ইতিকথা', 'মানিক বন্দ্যোপাধ্যায়'], ['সোজন বাদিয়ার ঘাট', 'জসীমউদ্‌দীন'],
    ['ঘরে বাইরে', 'রবীন্দ্রনাথ ঠাকুর'], ['পরিণীতা', 'শরৎচন্দ্র চট্টোপাধ্যায়'], ['বিষের বাঁশি', 'কাজী নজরুল ইসলাম'], ['অপরাজিত', 'বিভূতিভূষণ বন্দ্যোপাধ্যায়'],
    ['চোখের বালি', 'রবীন্দ্রনাথ ঠাকুর'], ['দুর্গেশনন্দিনী', 'বঙ্কিমচন্দ্র চট্টোপাধ্যায়'], ['পথের দাবী', 'শরৎচন্দ্র চট্টোপাধ্যায়'], ['চরিত্রহীন', 'শরৎচন্দ্র চট্টোপাধ্যায়'],
  ],
  hi: [
    ['गोदान', 'प्रेमचंद'], ['मधुशाला', 'हरिवंशराय बच्चन'], ['कामायनी', 'जयशंकर प्रसाद'], ['चंद्रकांता', 'देवकीनंदन खत्री'],
    ['रश्मिरथी', 'रामधारी सिंह दिनकर'], ['गुनाहों का देवता', 'धर्मवीर भारती'], ['मैला आँचल', 'फणीश्वरनाथ रेणु'], ['राग दरबारी', 'श्रीलाल शुक्ल'],
    ['गबन', 'प्रेमचंद'], ['तमस', 'भीष्म साहनी'], ['चित्रलेखा', 'भगवतीचरण वर्मा'], ['शेखर: एक जीवनी', 'अज्ञेय'],
    ['यामा', 'महादेवी वर्मा'], ['निर्मला', 'प्रेमचंद'], ['झूठा सच', 'यशपाल'], ['आधा गाँव', 'राही मासूम रज़ा'],
    ['रामचरितमानस', 'तुलसीदास'], ['साकेत', 'मैथिलीशरण गुप्त'], ['उर्वशी', 'रामधारी सिंह दिनकर'], ['अंधा युग', 'धर्मवीर भारती'],
    ['बाणभट्ट की आत्मकथा', 'हजारीप्रसाद द्विवेदी'], ['कर्मभूमि', 'प्रेमचंद'], ['आँसू', 'जयशंकर प्रसाद'], ['त्यागपत्र', 'जैनेंद्र कुमार'],
    ['आषाढ़ का एक दिन', 'मोहन राकेश'], ['रंगभूमि', 'प्रेमचंद'], ['कुरुक्षेत्र', 'रामधारी सिंह दिनकर'], ['परती परिकथा', 'फणीश्वरनाथ रेणु'],
    ['भारत-भारती', 'मैथिलीशरण गुप्त'], ['सेवासदन', 'प्रेमचंद'], ['मानसरोवर', 'प्रेमचंद'], ['कफ़न', 'प्रेमचंद'],
  ],
};

// One mixed shelf: the four languages taken in turn.
export const MIXED_SHELF = (() => {
  const lists = [SHELF_BOOKS.en, SHELF_BOOKS.bn, SHELF_BOOKS.hi, SHELF_BOOKS.ja];
  const out = [];
  for (let i = 0; out.length < lists.reduce((n, l) => n + l.length, 0); i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
})();
