declare module 'lunar-javascript' {
  export interface LunarInstance {
    getMonthInChinese(): string;
    getDayInChinese(): string;
    getYearInGanZhi(): string;
    getYearShengXiao(): string;
    getJieQi(): string;
    getFestivals(): string[];
  }
  export interface SolarInstance {
    getLunar(): LunarInstance;
    getFestivals(): string[];
  }
  export const Solar: {
    fromYmd(year: number, month: number, day: number): SolarInstance;
  };
}
