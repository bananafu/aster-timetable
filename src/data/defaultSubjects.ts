import { SUBJECT_TRADITIONAL_COLORS } from './traditionalColors'
import type { SchoolLevel } from '../types'

export interface SubjectCatalogEntry {
  catalogKey: string
  name: string
  shortName: string
  color: string
  applicableSchoolLevels: readonly SchoolLevel[]
  aliases: readonly string[]
  zhuyinAliases: readonly string[]
}

const BOTH_LEVELS = ['junior-high', 'senior-high'] as const satisfies readonly SchoolLevel[]
const JUNIOR_HIGH = ['junior-high'] as const satisfies readonly SchoolLevel[]
const SENIOR_HIGH = ['senior-high'] as const satisfies readonly SchoolLevel[]

// 課綱以領域統整部分國中課程；Toki 依教師實際排課常用的科目粒度顯示。
// 例如自然科學領域分為生物、理化、地球科學，藝術領域分為音樂、視覺藝術、表演藝術。
export const DEFAULT_SUBJECT_CATALOG = [
  { catalogKey: 'core.chinese-language', name: '國語文', shortName: '國', color: SUBJECT_TRADITIONAL_COLORS['core.chinese-language'].main, applicableSchoolLevels: BOTH_LEVELS, aliases: ['國文', '中文'], zhuyinAliases: ['ㄍㄨㄛˊㄩˇㄨㄣˊ', 'ㄍㄨㄛˊㄨㄣˊ'] },
  { catalogKey: 'core.english-language', name: '英語文', shortName: '英', color: SUBJECT_TRADITIONAL_COLORS['core.english-language'].main, applicableSchoolLevels: BOTH_LEVELS, aliases: ['英文', '英語'], zhuyinAliases: ['ㄧㄥㄩˇㄨㄣˊ', 'ㄧㄥㄨㄣˊ'] },
  { catalogKey: 'core.mathematics', name: '數學', shortName: '數', color: SUBJECT_TRADITIONAL_COLORS['core.mathematics'].main, applicableSchoolLevels: BOTH_LEVELS, aliases: ['數學科'], zhuyinAliases: ['ㄕㄨˋㄒㄩㄝˊ'] },
  { catalogKey: 'core.second-foreign-language', name: '第二外國語文', shortName: '二外', color: SUBJECT_TRADITIONAL_COLORS['core.second-foreign-language'].main, applicableSchoolLevels: BOTH_LEVELS, aliases: ['第二外語', '二外'], zhuyinAliases: ['ㄉㄧˋㄦˋㄨㄞˋㄍㄨㄛˊㄩˇㄨㄣˊ', 'ㄦˋㄨㄞˋ'] },
  { catalogKey: 'core.biology', name: '生物', shortName: '生', color: SUBJECT_TRADITIONAL_COLORS['core.biology'].main, applicableSchoolLevels: BOTH_LEVELS, aliases: ['生物科'], zhuyinAliases: ['ㄕㄥㄨˋ'] },
  { catalogKey: 'core.physical-science', name: '理化', shortName: '理', color: SUBJECT_TRADITIONAL_COLORS['core.physical-science'].main, applicableSchoolLevels: JUNIOR_HIGH, aliases: ['理化科'], zhuyinAliases: ['ㄌㄧˇㄏㄨㄚˋ', 'ㄌㄧˇ'] },
  { catalogKey: 'core.physics', name: '物理', shortName: '物', color: SUBJECT_TRADITIONAL_COLORS['core.physics'].main, applicableSchoolLevels: SENIOR_HIGH, aliases: ['物理科'], zhuyinAliases: ['ㄨˋㄌㄧˇ'] },
  { catalogKey: 'core.chemistry', name: '化學', shortName: '化', color: SUBJECT_TRADITIONAL_COLORS['core.chemistry'].main, applicableSchoolLevels: SENIOR_HIGH, aliases: ['化學科'], zhuyinAliases: ['ㄏㄨㄚˋㄒㄩㄝˊ'] },
  { catalogKey: 'core.earth-science', name: '地球科學', shortName: '地科', color: SUBJECT_TRADITIONAL_COLORS['core.earth-science'].main, applicableSchoolLevels: BOTH_LEVELS, aliases: ['地科'], zhuyinAliases: ['ㄉㄧˋㄑㄧㄡˊㄎㄜㄒㄩㄝˊ', 'ㄉㄧˋㄎㄜ'] },
  { catalogKey: 'core.science-inquiry', name: '自然科學探究與實作', shortName: '探究', color: SUBJECT_TRADITIONAL_COLORS['core.science-inquiry'].main, applicableSchoolLevels: SENIOR_HIGH, aliases: ['探究與實作', '自然探究'], zhuyinAliases: ['ㄊㄢˋㄐㄧㄡˋㄩˇㄕˊㄗㄨㄛˋ', 'ㄊㄢˋㄐㄧㄡˋ'] },
  { catalogKey: 'core.history', name: '歷史', shortName: '歷', color: SUBJECT_TRADITIONAL_COLORS['core.history'].main, applicableSchoolLevels: BOTH_LEVELS, aliases: ['歷史科'], zhuyinAliases: ['ㄌㄧˋㄕˇ'] },
  { catalogKey: 'core.geography', name: '地理', shortName: '地', color: SUBJECT_TRADITIONAL_COLORS['core.geography'].main, applicableSchoolLevels: BOTH_LEVELS, aliases: ['地理科'], zhuyinAliases: ['ㄉㄧˋㄌㄧˇ'] },
  { catalogKey: 'core.civics', name: '公民與社會', shortName: '公', color: SUBJECT_TRADITIONAL_COLORS['core.civics'].main, applicableSchoolLevels: BOTH_LEVELS, aliases: ['公民', '公民科'], zhuyinAliases: ['ㄍㄨㄥㄇㄧㄣˊㄩˇㄕㄜˋㄏㄨㄟˋ', 'ㄍㄨㄥㄇㄧㄣˊ'] },
  { catalogKey: 'core.health-education', name: '健康教育', shortName: '健教', color: SUBJECT_TRADITIONAL_COLORS['core.health-education'].main, applicableSchoolLevels: JUNIOR_HIGH, aliases: ['健康'], zhuyinAliases: ['ㄐㄧㄢˋㄎㄤㄐㄧㄠˋㄩˋ', 'ㄐㄧㄢˋㄎㄤ'] },
  { catalogKey: 'core.health-and-nursing', name: '健康與護理', shortName: '健護', color: SUBJECT_TRADITIONAL_COLORS['core.health-and-nursing'].main, applicableSchoolLevels: SENIOR_HIGH, aliases: ['健康護理', '健護'], zhuyinAliases: ['ㄐㄧㄢˋㄎㄤㄩˇㄏㄨˋㄌㄧˇ', 'ㄐㄧㄢˋㄏㄨˋ'] },
  { catalogKey: 'core.physical-education', name: '體育', shortName: '體', color: SUBJECT_TRADITIONAL_COLORS['core.physical-education'].main, applicableSchoolLevels: BOTH_LEVELS, aliases: ['體育科'], zhuyinAliases: ['ㄊㄧˇㄩˋ'] },
  { catalogKey: 'core.music', name: '音樂', shortName: '音', color: SUBJECT_TRADITIONAL_COLORS['core.music'].main, applicableSchoolLevels: BOTH_LEVELS, aliases: ['音樂科'], zhuyinAliases: ['ㄧㄣㄩㄝˋ'] },
  { catalogKey: 'core.visual-arts', name: '視覺藝術', shortName: '視', color: SUBJECT_TRADITIONAL_COLORS['core.visual-arts'].main, applicableSchoolLevels: JUNIOR_HIGH, aliases: ['視藝'], zhuyinAliases: ['ㄕˋㄐㄩㄝˊㄧˋㄕㄨˋ', 'ㄕˋㄧˋ'] },
  { catalogKey: 'core.performing-arts', name: '表演藝術', shortName: '表', color: SUBJECT_TRADITIONAL_COLORS['core.performing-arts'].main, applicableSchoolLevels: JUNIOR_HIGH, aliases: ['表藝'], zhuyinAliases: ['ㄅㄧㄠˇㄧㄢˇㄧˋㄕㄨˋ', 'ㄅㄧㄠˇㄧˋ'] },
  { catalogKey: 'core.fine-arts', name: '美術', shortName: '美', color: SUBJECT_TRADITIONAL_COLORS['core.fine-arts'].main, applicableSchoolLevels: SENIOR_HIGH, aliases: ['美術科'], zhuyinAliases: ['ㄇㄟˇㄕㄨˋ'] },
  { catalogKey: 'core.arts-life', name: '藝術生活', shortName: '藝生', color: SUBJECT_TRADITIONAL_COLORS['core.arts-life'].main, applicableSchoolLevels: SENIOR_HIGH, aliases: ['藝生'], zhuyinAliases: ['ㄧˋㄕㄨˋㄕㄥㄏㄨㄛˊ', 'ㄧˋㄕㄥ'] },
  { catalogKey: 'core.information-technology', name: '資訊科技', shortName: '資', color: SUBJECT_TRADITIONAL_COLORS['core.information-technology'].main, applicableSchoolLevels: BOTH_LEVELS, aliases: ['資訊', '資訊科'], zhuyinAliases: ['ㄗㄒㄩㄣˋㄎㄜㄐㄧˋ', 'ㄗㄒㄩㄣˋ'] },
  { catalogKey: 'core.living-technology', name: '生活科技', shortName: '生科', color: SUBJECT_TRADITIONAL_COLORS['core.living-technology'].main, applicableSchoolLevels: BOTH_LEVELS, aliases: ['生活科技科'], zhuyinAliases: ['ㄕㄥㄏㄨㄛˊㄎㄜㄐㄧˋ', 'ㄕㄥㄎㄜ'] },
  // 普通高中綜合活動領域包含生命教育、生涯規劃及家政；家政亦為國中正式科目。
  { catalogKey: 'core.home-economics', name: '家政', shortName: '家', color: SUBJECT_TRADITIONAL_COLORS['core.home-economics'].main, applicableSchoolLevels: BOTH_LEVELS, aliases: ['家政科'], zhuyinAliases: ['ㄐㄧㄚㄓㄥˋ'] },
  { catalogKey: 'core.scouting', name: '童軍', shortName: '童', color: SUBJECT_TRADITIONAL_COLORS['core.scouting'].main, applicableSchoolLevels: JUNIOR_HIGH, aliases: ['童軍教育'], zhuyinAliases: ['ㄊㄨㄥˊㄐㄩㄣ'] },
  { catalogKey: 'core.guidance', name: '輔導', shortName: '輔', color: SUBJECT_TRADITIONAL_COLORS['core.guidance'].main, applicableSchoolLevels: JUNIOR_HIGH, aliases: ['輔導活動'], zhuyinAliases: ['ㄈㄨˇㄉㄠˇ'] },
  { catalogKey: 'core.life-education', name: '生命教育', shortName: '命', color: SUBJECT_TRADITIONAL_COLORS['core.life-education'].main, applicableSchoolLevels: SENIOR_HIGH, aliases: ['生命'], zhuyinAliases: ['ㄕㄥㄇㄧㄥˋㄐㄧㄠˋㄩˋ', 'ㄕㄥㄇㄧㄥˋ'] },
  { catalogKey: 'core.career-planning', name: '生涯規劃', shortName: '涯', color: SUBJECT_TRADITIONAL_COLORS['core.career-planning'].main, applicableSchoolLevels: SENIOR_HIGH, aliases: ['生涯'], zhuyinAliases: ['ㄕㄥㄧㄚˊㄍㄨㄟㄏㄨㄚˋ', 'ㄕㄥㄧㄚˊ'] },
  { catalogKey: 'core.national-defense', name: '全民國防教育', shortName: '國防', color: SUBJECT_TRADITIONAL_COLORS['core.national-defense'].main, applicableSchoolLevels: SENIOR_HIGH, aliases: ['全民國防', '國防教育'], zhuyinAliases: ['ㄑㄩㄢˊㄇㄧㄣˊㄍㄨㄛˊㄈㄤˊㄐㄧㄠˋㄩˋ', 'ㄍㄨㄛˊㄈㄤˊ'] },
] as const satisfies readonly SubjectCatalogEntry[]

export const OPTIONAL_SUBJECT_CATALOG = [
  { catalogKey: 'optional.class-meeting', name: '班會', shortName: '班', color: SUBJECT_TRADITIONAL_COLORS['optional.class-meeting'].main, applicableSchoolLevels: BOTH_LEVELS, aliases: ['班級活動'], zhuyinAliases: ['ㄅㄢㄏㄨㄟˋ'] },
  { catalogKey: 'optional.club', name: '社團', shortName: '社', color: SUBJECT_TRADITIONAL_COLORS['optional.club'].main, applicableSchoolLevels: BOTH_LEVELS, aliases: ['社團活動'], zhuyinAliases: ['ㄕㄜˋㄊㄨㄢˊ'] },
  { catalogKey: 'optional.self-study', name: '自習', shortName: '自', color: SUBJECT_TRADITIONAL_COLORS['optional.self-study'].main, applicableSchoolLevels: BOTH_LEVELS, aliases: ['自修'], zhuyinAliases: ['ㄗˋㄒㄧˊ', 'ㄗˋㄒㄧㄡ'] },
  { catalogKey: 'optional.flexible-learning', name: '彈性學習', shortName: '彈', color: SUBJECT_TRADITIONAL_COLORS['optional.flexible-learning'].main, applicableSchoolLevels: BOTH_LEVELS, aliases: ['彈性課程'], zhuyinAliases: ['ㄊㄢˊㄒㄧㄥˋㄒㄩㄝˊㄒㄧˊ', 'ㄊㄢˊㄒㄧㄥˋ'] },
  { catalogKey: 'optional.school-developed', name: '校訂課程', shortName: '校', color: SUBJECT_TRADITIONAL_COLORS['optional.school-developed'].main, applicableSchoolLevels: BOTH_LEVELS, aliases: ['校本課程'], zhuyinAliases: ['ㄒㄧㄠˋㄉㄧㄥˋㄎㄜˋㄔㄥˊ', 'ㄒㄧㄠˋㄅㄣˇㄎㄜˋㄔㄥˊ'] },
] as const satisfies readonly SubjectCatalogEntry[]

