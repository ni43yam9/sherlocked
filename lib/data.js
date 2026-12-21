// Shared configuration for Vercel serverless API routes.
// Keep in sync with server.py for local development.

const ADMIN_PASSCODE = process.env.SHERLOCKED_ADMIN_PASS || "221B";

// Seconds between each level unlocking after Admin clicks "Start Event Now".
const UNLOCK_INTERVAL_SECONDS = 30;

const QUESTION_IMAGE_URLS = [
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300214/shldresources/lvl01_MU7gX05SUlAN58Z_funvi5.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300218/shldresources/lvl02_XBRlMR2Bv408Z0y_pf3mvm.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300225/shldresources/lvl03_sGluv2TChTbyLoB_fxmiwj.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300221/shldresources/lvl04_hZaxxYfjwblrEhY_yt98fc.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300224/shldresources/lvl05_ygY6N5PYDtTmjq1_o0g65g.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300226/shldresources/lvl06_7oQ2o8AVIslo3VH_kwtf65.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300229/shldresources/lvl07_Jq5cOs3CwoARERa_xnte4c.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300231/shldresources/lvl08_TEdfEYoV6OH262h_sl7tn2.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300234/shldresources/lvl09_EFKvhhu4Uho0sDu_owwuu5.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300236/shldresources/lvl10_rIxcu4yJNt5vKvY_cvfoei.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300241/shldresources/lvl11_RGHu37CoGCCk3Tj_mtvuoh.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300239/shldresources/lvl12_qJDifgDb1kcZ96b_lig1ru.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299739/shldresources/lvl13_A9hix5xDKBRVJBN_dguhny.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299740/shldresources/lvl14_I8mJoXfVyMX6Ylh_yf378j.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299740/shldresources/lvl15_wyMYYV66DwA0cZW_qtvwsw.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299742/shldresources/lvl16_bNWJYkDWYYDQf5R_epjwjf.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299744/shldresources/lvl17_STUqsrDE0AQagnW_uowqum.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299749/shldresources/lvl18_WbhjfaCyeEvDWyD_h5urtm.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300246/shldresources/lvl19_xyLKcvKPxarCzwE_zkcfrw.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299750/shldresources/lvl20_mJL4FWRTQ4V7OSn_gftsvm.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299751/shldresources/lvl21_cT4GWvqVjF28zJJ_ihp5tq.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299754/shldresources/lvl22_40fTguejYrQwr3P_zya4cz.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299756/shldresources/lvl23_Qj05adFwo3dS38l_dfaty2.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299758/shldresources/lvl24_zPBK95BbONxkG8p_qdpqqm.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299760/shldresources/lvl25__cT4GWvqVjF28zJJ_rybbuy.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300248/shldresources/lvl26_KPSyI0ChDaaCdZH_f50kpx.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299763/shldresources/lvl27_0HmIsLpI7OZBG24_vbfwkz.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299765/shldresources/lvl28_ZnmzGaCE2FOQlYU_gsbdj3.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299767/shldresources/lvl29_a9UmcSoBZp8x9sy_n2yxxr.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299769/shldresources/lvl30_FQ8AZIf1bcPyciA_zrr8gd.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299772/shldresources/lvl31_XNDgKx4m7y64mtE_ajgld4.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300248/shldresources/lvl32_M2HHOxbMs29xB6g_ehb63b.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299775/shldresources/lvl33_CgT7SZdtScjRmuj_ppj6te.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299779/shldresources/lvl34_nSpa3hmO4nH4cDp_zz9kqa.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299780/shldresources/lvl35_988x5XndFkjWrXs_qyz6fs.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299781/shldresources/lvl36_BJUhtLK3ipCUaW7_z8p5lb.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299784/shldresources/lvl37_aeAAqr9TwxtJzBr_tzdcrr.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299788/shldresources/lvl38_LgwQwDjyIEVdUCn_ewboqd.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299790/shldresources/lvl39_wkeFQXMOuuozK6L_af2few.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299794/shldresources/lvl40_fQzCxzj0SQP8YFF_grltz9.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299857/shldresources/lvl41_PznPmcVAHYqtPW7_rj6kve.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299859/shldresources/lvl42_TZrp1344jzjgbcF_t3kojr.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299862/shldresources/lvl43_Ijf3qoceIckBJSX_mqe1hy.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299864/shldresources/lvl44_VbTM5ObMBF8h7TG_mexpt5.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299866/shldresources/lvl45_F8siTpQReir4gWB_qmlwjt.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299897/shldresources/lvl46_JjWk2KcovrLPRww_mei3tq.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300209/shldresources/lvl47_uEII9oXd453ag0B_allyzb.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300209/shldresources/lvl48_cVtGHsxGrfWDdvS_d5kif6.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712303451/shldresources/lvl49_PkiRYbaWjhQniTq_kjddst.jpg",
  "https://res.cloudinary.com/dzybbktyr/image/upload/v1712303459/shldresources/lvl50_ngtZ9JNlYgBVtOy_ai2xme.jpg",
  "https://res.cloudinary.com/dnnge30kx/image/upload/v1712340803/ibbiuzslt7j0ha2s8qpq.jpg"
];

// Optional per-level answer key overrides (1-based level number -> answer string).
const ANSWER_KEYS = {
  // 1: "your_answer_for_level_1",
  // 2: "your_answer_for_level_2",
};

const QUESTIONS = QUESTION_IMAGE_URLS.map((url, i) => ({
  id: i + 1,
  title:
    "Level " +
    String(i + 1).padStart(2, "0") +
    (i === QUESTION_IMAGE_URLS.length - 1 ? " — Final Clue" : ""),
  image: url,
  unlockAfterSeconds: i * UNLOCK_INTERVAL_SECONDS,
  answer: ANSWER_KEYS[i + 1] || "answer" + (i + 1),
}));

module.exports = {
  ADMIN_PASSCODE,
  UNLOCK_INTERVAL_SECONDS,
  QUESTIONS,
};
