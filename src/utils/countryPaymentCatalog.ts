import type { Prisma } from "@prisma/client";
import { findCountryByIso, isoToFlag, normalizeDialCode } from "./countryCodes.js";

const COUNTRY_CATALOG_CSV = String.raw`No.,Country,ISO Code,Dial Code,Popular Wallets / Payment Apps,Major Banks
1,Afghanistan,AF,+93,"M-Paisa, Hesab Pay, Afghan Wireless Money (AWCC)","Azizi Bank, Afghanistan International Bank, Kabul Bank, Maiwand Bank"
2,Albania,AL,+355,"Bank apps (BKT, Raiffeisen), Apple Pay, Google Pay","BKT, Raiffeisen Bank Albania, Credins Bank, Intesa Sanpaolo Bank Albania, OTP Bank Albania"
3,Algeria,DZ,+213,"Baridimob (Algérie Poste), Edahabia card, Mobilis/Djezzy mobile payments","BNA, BEA, CPA, BADR, BDL"
4,American Samoa,AS,+1-684,"Apple Pay, Google Pay, PayPal","BankPacific, ANZ Amerika Samoa"
5,Andorra,AD,+376,"Apple Pay, Google Pay, Bank apps","Andbank, Crèdit Andorrà, MoraBanc, Vall Banc"
6,Angola,AO,+244,"Multicaixa Express, Unitel Money, Afrimoney","BAI, BFA, Banco BIC, Standard Bank Angola"
7,Anguilla,AI,+1-264,"Apple Pay, PayPal, Bank apps","National Bank of Anguilla, Scotiabank, CIBC Caribbean"
8,Antigua and Barbuda,AG,+1-268,"Bank apps, Apple Pay (limited), PayPal","ECAB (Eastern Caribbean Amalgamated Bank), Antigua Commercial Bank, Scotiabank, RBC"
9,Argentina,AR,+54,"Mercado Pago, Ualá, MODO, Naranja X, Cuenta DNI","Banco Nación, Santander Argentina, Banco Galicia, BBVA Argentina, Banco Macro"
10,Armenia,AM,+374,"Idram, Telcell, EasyPay","Ameriabank, Ardshinbank, ACBA Bank, Inecobank, Converse Bank"
11,Aruba,AW,+297,"Bank apps, Visa/Mastercard cards, PayPal","Aruba Bank, RBC Royal Bank Aruba, Caribbean Mercantile Bank (CMB)"
12,Australia,AU,+61,"Apple Pay, Google Pay, PayPal, Afterpay, Beem","Commonwealth Bank, Westpac, NAB, ANZ, Macquarie Bank"
13,Austria,AT,+43,"Apple Pay, Google Pay, PayPal, Bluecode, Wero","Erste Bank, Raiffeisen, Bank Austria (UniCredit), BAWAG, Oberbank"
14,Azerbaijan,AZ,+994,"Birbank (Kapital Bank), m10, ePul, Apple Pay","Kapital Bank, International Bank of Azerbaijan (IBA), PASHA Bank, Unibank"
15,Bahamas,BS,+1-242,"PayPal, Apple Pay, Bank apps","RBC Royal Bank, Scotiabank Bahamas, CIBC FirstCaribbean, Commonwealth Bank, Bank of The Bahamas"
16,Bahrain,BH,+973,"BenefitPay, stc pay, Apple Pay","National Bank of Bahrain (NBB), BBK, Bahrain Islamic Bank, KFH Bahrain, Standard Chartered Bahrain"
17,Bangladesh,BD,+880,"bKash, Nagad, Rocket (DBBL), Upay","Sonali Bank, Dutch-Bangla Bank, BRAC Bank, City Bank, Islami Bank Bangladesh"
18,Barbados,BB,+1-246,"Bank apps, PayPal, Apple Pay (limited)","Republic Bank, CIBC FirstCaribbean, Scotiabank, RBC Royal Bank, Sagicor Bank"
19,Belarus,BY,+375,"ERIP (national payment system), Belkart cards","Belarusbank, Belagroprombank, Priorbank, Belinvestbank, MTBank"
20,Belgium,BE,+32,"Bancontact, Payconiq/Wero, Apple Pay, PayPal","KBC, BNP Paribas Fortis, Belfius, ING Belgium, Argenta"
21,Belize,BZ,+501,"Bank apps, PayPal (limited)","Belize Bank, Atlantic Bank, Heritage Bank, Scotiabank Belize"
22,Benin,BJ,+229,"MTN MoMo, Moov Money, Celtiis Cash","Ecobank Bénin, Bank of Africa (BOA) Bénin, Orabank, UBA"
23,Bermuda,BM,+1-441,"Apple Pay, PayPal, Bank apps","Butterfield Bank, HSBC Bermuda, Clarien Bank"
24,Bhutan,BT,+975,"mBoB (Bank of Bhutan), BNB mPay, Bhutan QR payments","Bank of Bhutan, Bhutan National Bank, Druk PNB, T Bank, DK Bank"
25,Bolivia,BO,+591,"Tigo Money, QR Simple (interoperable QR)","Banco Unión, Banco Mercantil Santa Cruz, Banco Nacional de Bolivia (BNB), Banco BISA, Banco Ganadero"
26,Bosnia and Herzegovina,BA,+387,"Bank apps, Apple Pay, Google Pay","UniCredit Bank, Raiffeisen Bank, Sparkasse Bank, Intesa Sanpaolo Banka, NLB Banka"
27,Botswana,BW,+267,"Orange Money, MyZaka (Mascom), Smega (BTC), FNB eWallet","FNB Botswana, Standard Chartered, Absa Botswana, Stanbic Bank, Bank Gaborone"
28,Brazil,BR,+55,"Pix (instant payments), Mercado Pago, PicPay, Nubank","Banco do Brasil, Itaú Unibanco, Bradesco, Caixa Econômica Federal, Santander Brasil, Nubank"
29,British Virgin Islands,VG,+1-284,"PayPal, Apple Pay, Bank apps","CIBC FirstCaribbean, Scotiabank, Banco Popular, FirstBank"
30,Brunei,BN,+673,"BIBD NEXT, Baiduri Digital, DST Pay","BIBD, Baiduri Bank, Standard Chartered, Maybank"
31,Bulgaria,BG,+359,"Easypay, ePay.bg, Revolut, Apple Pay, Google Pay","UniCredit Bulbank, DSK Bank, First Investment Bank (Fibank), UBB, Eurobank Bulgaria (Postbank)"
32,Burkina Faso,BF,+226,"Orange Money, Moov Money, Coris Money, Sank Money","Coris Bank, Ecobank Burkina, Bank of Africa (BOA), UBA"
33,Burundi,BI,+257,"Lumicash (Econet), Ecocash","BANCOBU, Interbank Burundi, CRDB Bank Burundi, Ecobank"
34,Cambodia,KH,+855,"ABA Pay, Wing, Pi Pay, TrueMoney, Bakong (national system), ACLEDA Unity","ABA Bank, ACLEDA Bank, Canadia Bank, Wing Bank, Sathapana"
35,Cameroon,CM,+237,"MTN Mobile Money, Orange Money, Express Union Mobile","Afriland First Bank, Ecobank Cameroun, BICEC, SCB Cameroun, UBA"
36,Canada,CA,+1,"Apple Pay, Google Pay, PayPal, Interac e-Transfer","RBC, TD, Scotiabank, BMO, CIBC"
37,Cape Verde,CV,+238,"Vinti4 (national card network), Bank mobile apps","Banco Comercial do Atlântico (BCA), Caixa Económica de Cabo Verde, Banco Interatlântico, BCN"
38,Cayman Islands,KY,+1-345,"Apple Pay, PayPal, Bank apps","Cayman National Bank, Butterfield, RBC Cayman, Scotiabank Cayman"
39,Central African Republic,CF,+236,"Orange Money, Moov Africa Money","BPMC (Banque Populaire Maroco-Centrafricaine), Commercial Bank Centrafrique, Ecobank"
40,Chad,TD,+235,"Airtel Money, Moov Money","Ecobank Tchad, Commercial Bank Tchad, Orabank Tchad, BSIC"
41,Chile,CL,+56,"MACH, Tenpo, Mercado Pago, Webpay (gateway)","Banco de Chile, BancoEstado, Santander Chile, BCI, Scotiabank Chile"
42,China,CN,+86,"Alipay, WeChat Pay, UnionPay QuickPass, e-CNY (digital yuan)","ICBC, China Construction Bank, Agricultural Bank of China, Bank of China, Bank of Communications"
43,Colombia,CO,+57,"Nequi, Daviplata, Bancolombia A la Mano","Bancolombia, Davivienda, Banco de Bogotá, BBVA Colombia, Banco de Occidente"
44,Comoros,KM,+269,"Huri Money, Holo","BIC-Comores, Exim Bank Comores, Banque Fédérale de Commerce (BFC)"
45,Congo (Republic),CG,+242,"MTN Mobile Money, Airtel Money","BGFIBank Congo, LCB Bank, Ecobank Congo, Crédit du Congo"
46,Congo (Democratic Republic),CD,+243,"M-Pesa (Vodacom), Airtel Money, Orange Money, Afrimoney","Rawbank, Equity BCDC, Trust Merchant Bank (TMB), Ecobank RDC, Access Bank RDC"
47,Cook Islands,CK,+682,"Bank apps, Visa/Mastercard cards","Bank of the Cook Islands, Westpac, ANZ"
48,Costa Rica,CR,+506,"SINPE Móvil, Tigo Money, Apple Pay","Banco Nacional de Costa Rica, Banco de Costa Rica, BAC Credomatic, Banco Popular, Scotiabank Costa Rica"
49,Côte d'Ivoire,CI,+225,"Orange Money, MTN MoMo, Moov Money, Wave","SGBCI (Société Générale), Ecobank CI, Banque Atlantique, NSIA Banque, BICICI"
50,Croatia,HR,+385,"KEKS Pay, Revolut, Apple Pay, Google Pay","Zagrebačka banka, Privredna banka Zagreb (PBZ), Erste&Steiermärkische Bank, OTP banka, Raiffeisenbank Austria"
51,Cuba,CU,+53,"Transfermóvil (ETECSA), EnZona","BANDEC, Banco Popular de Ahorro (BPA), Banco Metropolitano"
52,Curaçao,CW,+599,"Bank apps, Visa/Mastercard cards","Maduro & Curiel's Bank (MCB), Banco di Caribe, Orco Bank"
53,Cyprus,CY,+357,"JCC Smart, Revolut, Apple Pay, Google Pay","Bank of Cyprus, Hellenic Bank, Eurobank Cyprus"
54,Czech Republic,CZ,+420,"Apple Pay, Google Pay, Revolut, Twisto","Česká spořitelna, ČSOB, Komerční banka, Raiffeisenbank, Moneta Money Bank"
55,Denmark,DK,+45,"MobilePay, Dankort, Apple Pay","Danske Bank, Nordea Danmark, Jyske Bank, Sydbank, Nykredit"
56,Djibouti,DJ,+253,"D-Money, Waafi","BCIMR, Salaam African Bank, Bank of Africa Djibouti"
57,Dominica,DM,+1-767,"Bank apps, PayPal","National Bank of Dominica, Scotiabank, RBC Dominica"
58,Dominican Republic,DO,+1-809 / 829 / 849,"Tpago, Apple Pay, Bank apps","Banco Popular Dominicano, Banreservas, BHD, Scotiabank DR"
59,Ecuador,EC,+593,"DeUna (Banco Pichincha), PayPhone","Banco Pichincha, Banco del Pacífico, Banco de Guayaquil, Produbanco, Banco Bolivariano"
60,Egypt,EG,+20,"Vodafone Cash, InstaPay, Orange Cash, Etisalat Cash, Fawry","National Bank of Egypt, Banque Misr, CIB, QNB Egypt, Banque du Caire"
61,El Salvador,SV,+503,"Tigo Money, Chivo Wallet (limited use)","Banco Agrícola, Banco Davivienda El Salvador, Banco Cuscatlán, Banco Hipotecario, BAC El Salvador"
62,Equatorial Guinea,GQ,+240,"Mobile money (Muni Dinero, Orange), Bank cards","BGFIBank GE, CCEI Bank GE, Ecobank"
63,Eritrea,ER,+291,Mostly cash; limited mobile banking,"Commercial Bank of Eritrea, Housing and Commerce Bank of Eritrea, Eritrean Development and Investment Bank"
64,Estonia,EE,+372,"Apple Pay, Google Pay, Smart-ID, Revolut","Swedbank, SEB, LHV, Coop Pank, Luminor"
65,Eswatini,SZ,+268,"MTN MoMo, Instacash (Eswatini Mobile)","Standard Bank Eswatini, FNB Eswatini, Nedbank Eswatini, Eswatini Development and Savings Bank"
66,Ethiopia,ET,+251,"Telebirr, CBE Birr, M-Pesa Ethiopia","Commercial Bank of Ethiopia, Dashen Bank, Awash Bank, Bank of Abyssinia"
67,Falkland Islands,FK,+500,"Cards, online banking (cash/cheques common)",Standard Chartered Bank (Stanley)
68,Faroe Islands,FO,+298,"Apple Pay, local card payments","Bank Nordik, Betri, Sparkassin"
69,Fiji,FJ,+679,"M-PAiSA, MyCash","BSP (Bank South Pacific), ANZ Fiji, Westpac Fiji, Bank of Baroda Fiji"
70,Finland,FI,+358,"MobilePay, Siirto, Apple Pay, Google Pay","Nordea Finland, OP Financial Group, Danske Bank Finland, S-Pankki, Handelsbanken"
71,France,FR,+33,"Wero, Paylib, Apple Pay, Google Pay, PayPal, Lydia/Sumeria","BNP Paribas, Crédit Agricole, Société Générale, BPCE (Caisse d'Epargne, Banque Populaire), Crédit Mutuel"
72,French Guiana,GF,+594,"Apple Pay, Paylib, PayPal","BRED Banque Populaire, Banque Postale, BNP Paribas"
73,French Polynesia,PF,+689,"Cards, bank apps, Apple Pay","Banque de Polynésie, Banque Socredo, Banque de Tahiti"
74,Gabon,GA,+241,"Airtel Money, Moov Money","BGFIBank Gabon, UGB (Union Gabonaise de Banque), Ecobank Gabon, Orabank Gabon"
75,Gambia,GM,+220,"Wave, Afrimoney (Africell), QMoney (Qcell)","Trust Bank, Access Bank Gambia, Ecobank Gambia, Standard Chartered Gambia, GTBank Gambia"
76,Georgia,GE,+995,"TBC Pay, Bank of Georgia app, Apple Pay, Google Pay","TBC Bank, Bank of Georgia, Liberty Bank, Basisbank, Credo Bank"
77,Germany,DE,+49,"PayPal, Apple Pay, Google Pay, Klarna, Wero","Deutsche Bank, Commerzbank, Sparkasse, ING Germany, DKB"
78,Ghana,GH,+233,"MTN MoMo, Telecel Cash, AT Money, G-Money, Zeepay","GCB Bank, Ecobank Ghana, Stanbic Bank Ghana, Absa Ghana, Fidelity Bank Ghana"
79,Gibraltar,GI,+350,"Apple Pay, PayPal","NatWest International Gibraltar, Gibraltar International Bank"
80,Greece,GR,+30,"Viva Wallet, Revolut, Apple Pay, Google Pay","National Bank of Greece, Piraeus Bank, Eurobank, Alpha Bank"
81,Greenland,GL,+299,"Cards, bank apps","BankNordik, GrønlandsBANKEN"
82,Grenada,GD,+1-473,"Bank apps, PayPal","Republic Bank Grenada, Grenada Co-operative Bank, Grenada Bank of Commerce"
83,Guadeloupe,GP,+590,"Apple Pay, Paylib, PayPal","Crédit Agricole Guadeloupe, BRED, Banque Postale"
84,Guam,GU,+1-671,"Apple Pay, Google Pay, PayPal","Bank of Guam, Bank of Hawaii, First Hawaiian Bank"
85,Guatemala,GT,+502,"Tigo Money, Bank mobile wallets","Banco Industrial, Banrural, BAC Credomatic, Banco G&T Continental, Banco Agromercantil"
86,Guernsey,GG,+44-1481,"Apple Pay, PayPal","Butterfield, HSBC Channel Islands, NatWest International"
87,Guinea,GN,+224,"Orange Money, MTN MoMo, Paycard","Ecobank Guinée, Société Générale Guinée, BICIGUI, Vista Bank Guinée"
88,Guinea-Bissau,GW,+245,"Orange Money, Mobile money","Ecobank Guinée-Bissau, BAO (Banco da África Ocidental), Orabank"
89,Guyana,GY,+592,Mobile Money Guyana (MMG),"Republic Bank Guyana, Demerara Bank, Citizens Bank Guyana, GBTI, Scotiabank Guyana"
90,Haiti,HT,+509,"MonCash (Digicel), NatCash (Natcom)","Unibank, Sogebank, Banque Nationale de Crédit (BNC), Banque de l'Union Haïtienne (BUH)"
91,Honduras,HN,+504,"Tigo Money, Claro Pay","Banco Atlántida, BAC Honduras, Ficohsa, Banpaís, Banco de Occidente"
92,Hong Kong,HK,+852,"PayMe (HSBC), Alipay HK, WeChat Pay HK, Octopus, Apple Pay, FPS","HSBC, Bank of China (Hong Kong), Hang Seng Bank, Standard Chartered HK, Bank of East Asia"
93,Hungary,HU,+36,"SimplePay, Barion, Revolut, Apple Pay, Google Pay","OTP Bank, K&H, MBH Bank, Erste Bank Hungary"
94,Iceland,IS,+354,"Aur, Kass, Apple Pay","Landsbankinn, Íslandsbanki, Arion Bank"
95,India,IN,+91,"UPI apps (PhonePe, Google Pay, Paytm, BHIM), Amazon Pay, MobiKwik","SBI, HDFC Bank, ICICI Bank, Axis Bank, Punjab National Bank, Kotak Mahindra"
96,Indonesia,ID,+62,"GoPay, OVO, DANA, ShopeePay, LinkAja, QRIS (national QR standard)","BCA, Bank Mandiri, BRI, BNI, CIMB Niaga"
97,Iran,IR,+98,"Shetab (national card network), Sep, Asan Pardakht, Bale","Bank Melli Iran, Bank Mellat, Bank Saderat, Bank Tejarat, Bank Sepah"
98,Iraq,IQ,+964,"ZainCash, Super Qi, FastPay, FIB","Rafidain Bank, Rasheed Bank, Trade Bank of Iraq, Bank of Baghdad, Kurdistan International Bank"
99,Ireland,IE,+353,"Revolut, Apple Pay, Google Pay, PayPal","AIB, Bank of Ireland, Permanent TSB"
100,Isle of Man,IM,+44-1624,"Apple Pay, PayPal","Isle of Man Bank, Lloyds Bank International, Nedbank Isle of Man"
101,Israel,IL,+972,"Bit (Bank Hapoalim), PayBox, Apple Pay, Google Pay","Bank Hapoalim, Bank Leumi, Israel Discount Bank, Mizrahi-Tefahot, First International Bank (FIBI)"
102,Italy,IT,+39,"Satispay, Postepay, Bancomat Pay, PayPal, Apple Pay, Google Pay","Intesa Sanpaolo, UniCredit, Banco BPM, Monte dei Paschi (MPS), BPER Banca, Poste Italiane (BancoPosta)"
103,Jamaica,JM,+1-876,"Lynk, PayPal","NCB (National Commercial Bank), Scotiabank Jamaica, JN Bank, Sagicor Bank, CIBC Caribbean"
104,Japan,JP,+81,"PayPay, Rakuten Pay, d Payment, au PAY, Merpay, Suica/PASMO","MUFG Bank, Mizuho Bank, SMBC (Sumitomo Mitsui), Resona Bank, Japan Post Bank, Rakuten Bank"
105,Jersey,JE,+44-1534,"Apple Pay, PayPal","HSBC Jersey, NatWest International, Lloyds Bank International, Santander"
106,Jordan,JO,+962,"CliQ, Zain Cash, Orange Money, Dinarak","Arab Bank, Housing Bank (HBTF), Bank al Etihad, Jordan Kuwait Bank, Cairo Amman Bank"
107,Kazakhstan,KZ,+7,"Kaspi.kz, Halyk Homebank, Freedom Pay","Halyk Bank, Kaspi Bank, Jusan Bank, ForteBank, Bank CenterCredit"
108,Kenya,KE,+254,"M-Pesa, Airtel Money, T-Kash, PayPal","KCB, Equity Bank, Co-operative Bank, Absa Kenya, Stanbic Kenya, NCBA"
109,Kiribati,KI,+686,Mostly cash; bank apps,"Bank of Kiribati, ANZ"
110,Kosovo,XK,+383,"Bank mobile apps, limited wallets","Raiffeisen Bank Kosovo, ProCredit Bank Kosovo, TEB Bank, NLB Bank Kosovo"
111,Kuwait,KW,+965,"KNET (debit network), Apple Pay, Google Pay, Tap Payments","National Bank of Kuwait (NBK), Kuwait Finance House (KFH), Burgan Bank, Gulf Bank, Boubyan Bank"
112,Kyrgyzstan,KG,+996,"Elsom, O!Dengi, MegaPay, Balance.kg","Optima Bank, KICB, Demir Bank, Bakai Bank, Aiyl Bank, MBank"
113,Laos,LA,+856,"BCEL OnePay, U-Money, M-Money, LaoQR","BCEL, Lao Development Bank, Joint Development Bank (JDB), Agricultural Promotion Bank, Lao-Viet Bank"
114,Latvia,LV,+371,"Revolut, Apple Pay, Google Pay, Bank apps","Swedbank Latvia, SEB Latvia, Citadele, Luminor, Rietumu"
115,Lebanon,LB,+961,"OMT Pay, Whish Money, Apple Pay","Bank Audi, BLOM Bank, Byblos Bank, Bank of Beirut, Fransabank"
116,Lesotho,LS,+266,"M-Pesa (Vodacom), EcoCash","Standard Lesotho Bank, Nedbank Lesotho, FNB Lesotho, Lesotho PostBank"
117,Liberia,LR,+231,"Orange Money, MTN MoMo","Ecobank Liberia, GTBank Liberia, LBDI, Access Bank Liberia, UBA Liberia"
118,Libya,LY,+218,"Sadad payments, Bank apps","Jumhouria Bank, Wahda Bank, National Commercial Bank, Bank of Commerce and Development"
119,Liechtenstein,LI,+423,"TWINT, Apple Pay","LGT Bank, Liechtensteinische Landesbank (LLB), VP Bank, Bank Frick"
120,Lithuania,LT,+370,"Revolut, Paysera, Apple Pay, Google Pay","Swedbank Lithuania, SEB Lithuania, Luminor, Artea Bankas"
121,Luxembourg,LU,+352,"Digicash, Apple Pay, Google Pay, PayPal","BGL BNP Paribas, Spuerkeess (BCEE), BIL, Raiffeisen Luxembourg, ING Luxembourg"
122,Macau,MO,+853,"MPay, Alipay, WeChat Pay, Octopus","Bank of China Macau, BNU (Banco Nacional Ultramarino), ICBC Macau, Tai Fung Bank, Luso International Banking"
123,Madagascar,MG,+261,"MVola, Orange Money, Airtel Money","BNI Madagascar, BOA Madagascar, BFV-Société Générale, BMOI, MCB Madagascar"
124,Malawi,MW,+265,"Airtel Money, TNM Mpamba","National Bank of Malawi, Standard Bank Malawi, FDH Bank, First Capital Bank, NBS Bank"
125,Malaysia,MY,+60,"Touch 'n Go eWallet, GrabPay, Boost, ShopeePay, MAE (Maybank)","Maybank, CIMB, Public Bank, RHB, Hong Leong Bank"
126,Maldives,MV,+960,"BML MobilePay, Dhiraagu Pay, Ooredoo m-Faisaa","Bank of Maldives (BML), Maldives Islamic Bank, SBI Maldives, Commercial Bank of Maldives"
127,Mali,ML,+223,"Orange Money, Moov Money","Banque Malienne de Solidarité (BMS), Bank of Africa Mali, BIM, Ecobank Mali"
128,Malta,MT,+356,"Revolut, Apple Pay, Google Pay","Bank of Valletta (BOV), HSBC Malta, APS Bank, BNF Bank"
129,Marshall Islands,MH,+692,Mostly cash; bank cards,"Bank of Guam, Bank of the Marshall Islands"
130,Martinique,MQ,+596,"Apple Pay, Paylib, PayPal","Crédit Agricole Martinique-Guyane, BRED, BNP Paribas, Banque Postale"
131,Mauritania,MR,+222,"Bankily (BMCI), Sedad (BPM), Masrvi","BMCI Mauritanie, Générale de Banque de Mauritanie (GBM), Banque Populaire de Mauritanie, Banque Nationale de Mauritanie (BNM)"
132,Mauritius,MU,+230,"MCB Juice, MyT Money, Blink, MauBank WithMe","MCB, SBM Bank, MauBank, Absa Mauritius, Bank One"
133,Mayotte,YT,+262,"Apple Pay, Paylib","BFC Océan Indien, BRED, Banque Postale"
134,Mexico,MX,+52,"Mercado Pago, SPEI/CoDi, Apple Pay, Google Pay, Spin by OXXO","BBVA México, Banorte, Santander México, Citibanamex, Banco Azteca"
135,Micronesia,FM,+691,Mostly cash; bank cards,"Bank of the FSM, Bank of Guam"
136,Moldova,MD,+373,"MIA (instant payments), Paynet, Orange Money, Apple Pay","Moldova Agroindbank (MAIB), Moldindconbank (MICB), Victoriabank, Mobiasbancă, ProCredit Bank Moldova"
137,Monaco,MC,+377,"Apple Pay, Google Pay, PayPal","Compagnie Monégasque de Banque (CMB), CFM Indosuez, Crédit Foncier de Monaco"
138,Mongolia,MN,+976,"QPay, SocialPay (Golomt), Most Money, Toki","Khan Bank, Golomt Bank, TDB (Trade and Development Bank), XacBank, State Bank of Mongolia"
139,Montenegro,ME,+382,"Bank apps, Apple Pay/Google Pay (limited)","CKB Bank, Erste Bank Montenegro, NLB Banka Montenegro, Hipotekarna banka"
140,Montserrat,MS,+1-664,"Bank apps, cards","Bank of Montserrat, Montserrat Building Society"
141,Morocco,MA,+212,"inwi money, Orange Money, M-Wallet, CIH Pay","Attijariwafa bank, Banque Populaire, Bank of Africa (BMCE), CIH Bank, Crédit Agricole du Maroc"
142,Mozambique,MZ,+258,"M-Pesa Mozambique, mKesh, e-Mola","BCI, Millennium bim, Standard Bank Mozambique, Absa Moçambique, Moza Banco"
143,Myanmar,MM,+95,"KBZPay, Wave Money, AYA Pay, CB Pay","KBZ Bank, CB Bank, AYA Bank, UAB (United Amara Bank)"
144,Namibia,NA,+264,"FNB eWallet, Blue Wallet (Bank Windhoek), PayToday","Bank Windhoek, FNB Namibia, Standard Bank Namibia, Nedbank Namibia, Bank BIC Namibia"
145,Nauru,NR,+674,Mostly cash,Bendigo Bank (agency)
146,Nepal,NP,+977,"eSewa, Khalti, IME Pay, Fonepay, Connect IPS","Nabil Bank, NIC Asia, Global IME Bank, Nepal Investment Mega Bank, NMB Bank"
147,Netherlands,NL,+31,"iDEAL, Wero, Tikkie, Apple Pay, Google Pay, PayPal","ING, ABN AMRO, Rabobank, SNS Bank, bunq"
148,New Caledonia,NC,+687,"Bank apps, Apple Pay (limited)","BCI (Banque Calédonienne d'Investissement), SGCB, BNC, BNP Paribas NC"
149,New Zealand,NZ,+64,"Apple Pay, Google Pay, PayPal, Afterpay","ANZ NZ, ASB, BNZ, Westpac NZ, Kiwibank"
150,Nicaragua,NI,+505,"Tigo Money, Bank mobile wallets","BAC Nicaragua, Banpro, Lafise Bancentro, Banco Avanz"
151,Niger,NE,+227,"Orange Money, Airtel Money, Moov Money","BOA Niger, Ecobank Niger, BSIC Niger"
152,Nigeria,NG,+234,"OPay, PalmPay, Moniepoint, Paga, Kuda","First Bank of Nigeria, GTBank, Zenith Bank, Access Bank, UBA"
153,Niue,NU,+683,Mostly cash; bank cards,"Bank South Pacific, Niue Development Bank"
154,North Korea,KP,+850,Closed domestic systems only (not open to foreign wallets),"Foreign Trade Bank of DPRK, Korea Daesong Bank, Central Bank of DPRK"
155,North Macedonia,MK,+389,"Bank apps, Apple Pay (limited)","NLB Banka, Stopanska Banka, Halkbank, Sparkasse Bank Makedonija"
156,Northern Mariana Islands,MP,+1-670,"Apple Pay, PayPal","Bank of Guam, BankPacific, Bank of Saipan"
157,Norway,NO,+47,"Vipps, Apple Pay, Google Pay","DNB, Nordea Norway, SpareBank 1, Handelsbanken, Danske Bank Norway"
158,Oman,OM,+968,"Thawani Pay, Apple Pay, Google Pay, MPClear","Bank Muscat, Sohar International, National Bank of Oman, Bank Dhofar, Oman Arab Bank"
159,Pakistan,PK,+92,"JazzCash, Easypaisa, SadaPay, NayaPay, Raast (instant payments)","HBL, UBL, MCB Bank, Allied Bank, Meezan Bank, Bank Alfalah"
160,Palau,PW,+680,Mostly cash; bank cards,"Bank of Guam, BankPacific, NDBP (National Development Bank of Palau)"
161,Palestine,PS,+970,"Jawwal Pay, PalPay, Reflect","Bank of Palestine, Palestine Islamic Bank, Arab Bank Palestine, Cairo Amman Bank, Quds Bank"
162,Panama,PA,+507,"Yappy (Banco General), Nequi Panamá","Banco General, Banistmo, Global Bank, BAC Panama, Banco Nacional de Panamá"
163,Papua New Guinea,PG,+675,"CellMoni (Digicel), BSP mobile banking","BSP (Bank South Pacific), Kina Bank, Westpac PNG, Credit Corporation"
164,Paraguay,PY,+595,"Tigo Money, Billetera Personal, Zimple","Banco Itaú Paraguay, Banco Continental, Sudameris Bank, Visión Banco, Banco Basa"
165,Peru,PE,+51,"Yape (BCP), Plin, Tunki (Interbank)","BCP, BBVA Perú, Interbank, Scotiabank Perú, Banco de la Nación"
166,Philippines,PH,+63,"GCash, Maya, GrabPay, ShopeePay, Coins.ph","BDO, BPI, Metrobank, Landbank, PNB, Security Bank"
167,Poland,PL,+48,"BLIK, Przelewy24, Revolut, Apple Pay, Google Pay","PKO Bank Polski, Bank Pekao, mBank, ING Bank Śląski, Santander Bank Polska, Millennium"
168,Portugal,PT,+351,"MB WAY, Apple Pay, Google Pay, PayPal, Revolut","Caixa Geral de Depósitos, Millennium bcp, Novo Banco, Santander Portugal, BPI"
169,Puerto Rico,PR,+1-787 / 939,"ATH Móvil, Apple Pay, Zelle, Venmo, PayPal","Banco Popular de Puerto Rico, FirstBank, Oriental Bank, Banco Cooperativo"
170,Qatar,QA,+974,"Ooredoo Money, Fawran, Apple Pay, Google Pay","Qatar National Bank (QNB), Commercial Bank of Qatar, Doha Bank, Dukhan Bank, QIIB, Masraf Al Rayan"
171,Réunion,RE,+262,"Apple Pay, Paylib","Banque de La Réunion, BFC Océan Indien, BNP Paribas Réunion, Crédit Agricole Réunion"
172,Romania,RO,+40,"Revolut, BT Pay, Apple Pay, Google Pay","Banca Transilvania, BCR (Erste), BRD (Société Générale), Raiffeisen Romania, ING Romania, CEC Bank"
173,Russia,RU,+7,"SBP (Faster Payments System), Mir Pay, SberPay, YooMoney, T-Pay","Sberbank, VTB, Gazprombank, Alfa-Bank, T-Bank (Tinkoff)"
174,Rwanda,RW,+250,"MTN MoMo, Airtel Money","Bank of Kigali, I&M Bank Rwanda, Equity Bank Rwanda, Access Bank Rwanda, KCB Rwanda"
175,Saint Barthélemy,BL,+590,"Apple Pay, Paylib","BRED, Crédit Agricole, Banque Postale"
176,Saint Helena,SH,+290,Cards only (limited),Bank of St Helena
177,Saint Kitts and Nevis,KN,+1-869,"Bank apps, PayPal","St. Kitts-Nevis-Anguilla National Bank, Bank of Nevis, RBC, Scotiabank St Kitts"
178,Saint Lucia,LC,+1-758,"Bank apps, PayPal","Bank of Saint Lucia, RBC Royal Bank, Scotiabank, First National Bank Saint Lucia"
179,Saint Martin,MF,+590,"Apple Pay, Paylib","BRED, Banque Postale, Crédit Agricole"
180,Saint Pierre and Miquelon,PM,+508,"Cards, Apple Pay (limited)","Banque de Saint-Pierre-et-Miquelon (BDSPM), Banque Postale"
181,Saint Vincent and the Grenadines,VC,+1-784,"Bank apps, PayPal","Bank of Saint Vincent and the Grenadines, National Commercial Bank (SVG), CIBC FirstCaribbean, Scotiabank"
182,Samoa,WS,+685,Mostly cash; bank mobile apps,"ANZ Samoa, BSP Samoa, Westpac Samoa"
183,San Marino,SM,+378,"Apple Pay, Google Pay, PayPal","Banca di San Marino, Banca CRSM, Banca Agricola Commerciale"
184,São Tomé and Príncipe,ST,+239,"Mobile money (limited), Visa cards","BISTP, Ecobank STP, Afriland First Bank"
185,Saudi Arabia,SA,+966,"stc pay, mada Pay, Apple Pay, Urpay","Saudi National Bank (SNB), Al Rajhi Bank, Riyad Bank, SABB, Banque Saudi Fransi, Alinma Bank"
186,Senegal,SN,+221,"Wave, Orange Money, Free Money, Wizall Money","CBAO, SGBS, Ecobank Sénégal, BICIS, La Banque Agricole"
187,Serbia,RS,+381,"IPS NBS (instant payments/QR), Apple Pay, Google Pay","Banca Intesa, Komercijalna Banka, Raiffeisen Banka, UniCredit Bank Serbia, AIK Banka"
188,Seychelles,SC,+248,"Bank apps, cards","Seychelles Commercial Bank (SCB), MCB Seychelles, Absa Seychelles, Nouvobanq"
189,Sierra Leone,SL,+232,"Orange Money, Africell Money","Sierra Leone Commercial Bank, Rokel Commercial Bank, Ecobank SL, Union Trust Bank, GTBank SL"
190,Singapore,SG,+65,"PayNow, GrabPay, NETS, Apple Pay, Google Pay, ShopeePay","DBS, OCBC, UOB, Standard Chartered Singapore, Citibank Singapore, Maybank Singapore"
191,Sint Maarten,SX,+1-721,"Apple Pay, PayPal, Bank apps","Windward Islands Bank (WIB), RBC, Scotiabank"
192,Slovakia,SK,+421,"Apple Pay, Google Pay, Revolut","Slovenská sporiteľňa, VÚB Banka, Tatra banka, ČSOB Slovakia, Poštová banka"
193,Slovenia,SI,+386,"Flik (NLB), Revolut, Apple Pay, Google Pay","NLB, Nova KBM, SKB Banka, UniCredit Slovenia"
194,Solomon Islands,SB,+677,Mostly cash; bank mobile apps,"BSP Solomon Islands, Westpac Solomon Islands, ANZ"
195,Somalia,SO,+252,"EVC Plus (Hormuud), eDahab, Sahal (Golis), ZAAD (Telesom)","Premier Bank, Dahabshiil Bank, Salaam Somali Bank, IBS Bank, Amal Bank"
196,South Africa,ZA,+27,"SnapScan, Zapper, FNB eWallet, Capitec Pay, PayShap, Apple Pay","Standard Bank, FNB, Absa, Nedbank, Capitec, Discovery Bank, TymeBank"
197,South Korea,KR,+82,"KakaoPay, Naver Pay, Toss Pay, Samsung Pay, Apple Pay","KB Kookmin, Shinhan Bank, Woori Bank, Hana Bank, NH NongHyup, KakaoBank"
198,South Sudan,SS,+211,mGurush (MTN),"KCB South Sudan, Equity Bank South Sudan, Co-operative Bank of South Sudan, Stanbic South Sudan"
199,Spain,ES,+34,"Bizum, Apple Pay, Google Pay, PayPal, Revolut","Santander, BBVA, CaixaBank, Banco Sabadell, Bankinter"
200,Sri Lanka,LK,+94,"Genie, FriMi, eZ Cash, mCash, LankaQR","Bank of Ceylon, People's Bank, Commercial Bank of Ceylon, Hatton National Bank (HNB), Sampath Bank, Seylan Bank"
201,Sudan,SD,+249,"Bankak (Bank of Khartoum), mBOK, Cashi","Bank of Khartoum, Faisal Islamic Bank, Omdurman National Bank, Al Salam Bank"
202,Suriname,SR,+597,"Bank apps, cards","Hakrinbank, De Surinaamsche Bank (DSB), Republic Bank Suriname, Finabank, Surinaamse Postspaarbank"
203,Sweden,SE,+46,"Swish, Klarna, Apple Pay, Google Pay","Swedbank, Handelsbanken, SEB, Nordea Sweden, Danske Bank Sweden"
204,Switzerland,CH,+41,"TWINT, PostFinance Pay, Apple Pay, Google Pay, PayPal","UBS, Zürcher Kantonalbank, PostFinance, Raiffeisen Switzerland, Julius Baer, Migros Bank"
205,Syria,SY,+963,"Syriatel Cash, MTN Cash, ShamCash","Commercial Bank of Syria, Banque BEMO Saudi Fransi, Syria International Islamic Bank, Bank of Syria and Overseas"
206,Taiwan,TW,+886,"LINE Pay, JKOPay, Taiwan Pay, Apple Pay, Google Pay","Bank of Taiwan, Cathay United Bank, CTBC Bank, E.SUN Bank, Taipei Fubon Bank, Mega Bank"
207,Tajikistan,TJ,+992,"Korti Milli (national card), Alif Mobi, DC Wallet (Dushanbe City Bank)","Orienbank, Amonatbonk, Eskhata Bank, Tojiksodirotbank, Dushanbe City Bank, Alif Bank"
208,Tanzania,TZ,+255,"M-Pesa (Vodacom), Mixx by Yas (Tigo Pesa), Airtel Money, HaloPesa, Selcom","CRDB Bank, NMB Bank, NBC, Stanbic Tanzania, Equity Bank Tanzania"
209,Thailand,TH,+66,"PromptPay, TrueMoney Wallet, Rabbit LINE Pay, ShopeePay, K PLUS","Bangkok Bank, Kasikornbank, SCB (Siam Commercial Bank), Krungthai Bank, Krungsri, ttb"
210,Timor-Leste,TL,+670,"Bank mobile apps, cash widely used","BNCTL, Bank Mandiri Timor-Leste, ANZ Timor-Leste"
211,Togo,TG,+228,"T-Money (Togocel), Flooz (Moov Africa)","Ecobank Togo, Orabank Togo, UTB, BTCI, Banque Atlantique Togo"
212,Tokelau,TK,+690,NZ$ cash; limited services,No commercial banks (limited services via NZ/Samoa)
213,Tonga,TO,+676,"Digicel mobile money (limited), Bank apps","Tonga Development Bank, BSP Tonga, ANZ Tonga"
214,Trinidad and Tobago,TT,+1-868,"WiPay, PayPal","Republic Bank, First Citizens Bank, Scotiabank T&T, RBC Royal Bank, JMMB Bank"
215,Tunisia,TN,+216,"D17 (La Poste Tunisienne), Flouci, e-Dinar","BIAT, STB, BNA, Amen Bank, Attijari Bank Tunisia"
216,Turkey,TR,+90,"Papara, Tosla, Paycell, Hepsipay, Troy (card scheme), FAST (instant payments), Apple Pay","Ziraat Bankası, İş Bankası, Garanti BBVA, Akbank, Yapı Kredi, Halkbank, QNB Finansbank"
217,Turkmenistan,TM,+993,Local bank cards (Altyn Asyr); limited wallets,"Rysgal Bank, Senagat Bank, Turkmenbashy Bank, Halkbank Turkmenistan"
218,Turks and Caicos Islands,TC,+1-649,"PayPal, Apple Pay, Bank apps","Scotiabank, CIBC FirstCaribbean, TCI Bank Limited"
219,Tuvalu,TV,+688,Mostly cash,National Bank of Tuvalu
220,U.S. Virgin Islands,VI,+1-340,"Apple Pay, Google Pay, PayPal, Venmo, Zelle","Banco Popular, FirstBank, Scotiabank"
221,Uganda,UG,+256,"MTN MoMo, Airtel Money, Chipper Cash","Stanbic Uganda, Centenary Bank, dfcu, Absa Uganda, Equity Bank Uganda"
222,Ukraine,UA,+380,"Monobank, Privat24, Apple Pay, Google Pay, Portmone","PrivatBank, Oschadbank, Raiffeisen Bank Ukraine, Monobank, PUMB"
223,United Arab Emirates,AE,+971,"Apple Pay, Samsung Pay, Careem Pay, Payit, Botim Money","Emirates NBD, First Abu Dhabi Bank (FAB), ADCB, Dubai Islamic Bank (DIB), Mashreq, RAKBANK"
224,United Kingdom,GB,+44,"Apple Pay, Google Pay, PayPal, Klarna, Revolut","Barclays, HSBC UK, Lloyds, NatWest, Santander UK, Monzo, Starling"
225,United States,US,+1,"Apple Pay, Google Pay, PayPal, Venmo, Cash App, Zelle","JPMorgan Chase, Bank of America, Wells Fargo, Citibank, U.S. Bank, Capital One"
226,Uruguay,UY,+598,"Prex, Mercado Pago, Midinero (Antel)","BROU, Itaú Uruguay, Santander Uruguay, Scotiabank Uruguay"
227,Uzbekistan,UZ,+998,"Click, Payme, Paynet, Uzum Bank","National Bank of Uzbekistan (NBU), Sanoat Qurilish Bank, Agrobank, Ipoteka Bank, Kapitalbank, Xalq Bank"
228,Vanuatu,VU,+678,"M-Vatu, Digicel","National Bank of Vanuatu (NBV), BSP Vanuatu, Westpac Vanuatu"
229,Vatican City,VA,+39-06 698,Euro cards only (limited),Institute for the Works of Religion (IOR)
230,Venezuela,VE,+58,"Pago Móvil, Zelle, Binance Pay","Banesco, Banco de Venezuela, Banco Mercantil, BBVA Provincial, Banco del Tesoro"
231,Vietnam,VN,+84,"MoMo, ZaloPay, ViettelPay, VNPay, ShopeePay","Vietcombank, VietinBank, BIDV, Agribank, Techcombank, MB Bank"
232,Wallis and Futuna,WF,+681,Cash and bank cards (XPF),Banque de Wallis-et-Futuna (BWF)
233,Western Sahara,EH,+212,"inwi money, M-Wallet (Moroccan services)","Attijariwafa bank, Banque Populaire, Bank of Africa (Moroccan banks)"
234,Yemen,YE,+967,"Jaib, Floosak (Al-Kuraimi), OneCash (Sabafon), Jawali (Yemen Mobile)","Yemen Kuwait Bank, Tadhamon International Islamic Bank, Al-Kuraimi Bank, International Bank of Yemen"
235,Zambia,ZM,+260,"MTN MoMo, Airtel Money, Zamtel Kwacha","Zanaco, Stanbic Zambia, Absa Zambia, FNB Zambia, Standard Chartered Zambia"
236,Zimbabwe,ZW,+263,"EcoCash, OneMoney (NetOne), InnBucks, ZIPIT","CBZ Bank, Stanbic Zimbabwe, FBC Bank, NMB Bank, Steward Bank, ZB Bank"`;

export interface CountryCatalogEntry {
  orderNo: number;
  countryName: string;
  iso2: string;
  countryCode: string;
  dialCodeDisplay: string;
  flag: string;
  wallets: string[];
  banks: string[];
}

const parseCsvLine = (line: string): string[] => {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      fields.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
};

export const splitTopLevelCommas = (value?: string | null): string[] => {
  if (!value || typeof value !== "string") return [];
  const items: string[] = [];
  let current = "";
  let depth = 0;

  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === "(") depth++;
    else if (ch === ")" && depth > 0) depth--;

    if (ch === "," && depth === 0) {
      const cleaned = current.trim();
      if (cleaned) items.push(cleaned);
      current = "";
    } else {
      current += ch;
    }
  }

  const tail = current.trim();
  if (tail) items.push(tail);
  return items;
};

const resolvePrimaryDialCode = (iso2: string, rawDial?: string): string => {
  const known = findCountryByIso(iso2);
  if (known?.dialCode) return known.dialCode;

  const firstPart = String(rawDial || "").split("/")[0]?.trim() || "";
  return normalizeDialCode(firstPart) || "+1";
};

export const COUNTRY_PAYMENT_CATALOG: CountryCatalogEntry[] =
  COUNTRY_CATALOG_CSV.split(/\r?\n/)
    .slice(1)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [
        orderNo,
        countryName = "",
        isoRaw = "",
        dialCodeDisplay = "",
        walletsRaw = "",
        banksRaw = "",
      ] = parseCsvLine(line);
      const iso2 = isoRaw.toUpperCase().trim();
      const countryCode = resolvePrimaryDialCode(iso2, dialCodeDisplay);

      return {
        orderNo: Number(orderNo) || 0,
        countryName,
        iso2,
        countryCode,
        dialCodeDisplay: dialCodeDisplay || countryCode,
        flag: isoToFlag(iso2),
        wallets: splitTopLevelCommas(walletsRaw),
        banks: splitTopLevelCommas(banksRaw),
      };
    });

export const buildPaymentDestinationSeedDocs = (
  adminId?: string | null
): Prisma.PaymentDestinationCreateManyInput[] => {
  const docs: Prisma.PaymentDestinationCreateManyInput[] = [];

  for (const entry of COUNTRY_PAYMENT_CATALOG) {
    for (const walletLabel of entry.wallets) {
      docs.push({
        type: "wallet",
        name: walletLabel,
        walletName: walletLabel,
        walletId: "",
        countryName: entry.countryName,
        countryIso: entry.iso2,
        countryCode: entry.countryCode,
        dialCodeDisplay: entry.dialCodeDisplay,
        minAmount: 100,
        maxAmount: 5000000,
        dailyLimit: 10000000,
        isActive: true,
        sourceTag: "country_catalog",
        createdBy: adminId || null,
        updatedBy: adminId || null,
      });
    }

    for (const bankLabel of entry.banks) {
      docs.push({
        type: "bank",
        name: bankLabel,
        bankName: bankLabel,
        accountNumber: "",
        ifscCode: "",
        branchName: "",
        accountHolderName: "",
        countryName: entry.countryName,
        countryIso: entry.iso2,
        countryCode: entry.countryCode,
        dialCodeDisplay: entry.dialCodeDisplay,
        minAmount: 100,
        maxAmount: 5000000,
        dailyLimit: 10000000,
        isActive: true,
        sourceTag: "country_catalog",
        createdBy: adminId || null,
        updatedBy: adminId || null,
      });
    }
  }

  return docs;
};
