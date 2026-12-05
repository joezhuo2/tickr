const LIST = `
#Broad US equity
SPY|SPDR S&P 500
IVV|iShares Core S&P 500
VOO|Vanguard S&P 500
VTI|Vanguard Total Stock Market
QQQ|Invesco Nasdaq 100
QQQM|Invesco Nasdaq 100 (mini)
DIA|SPDR Dow Jones 30
IWM|iShares Russell 2000
IWB|iShares Russell 1000
RSP|S&P 500 Equal Weight
MDY|SPDR S&P MidCap 400
IJH|iShares Core S&P MidCap
IJR|iShares Core S&P SmallCap
VO|Vanguard Mid-Cap
VB|Vanguard Small-Cap
#Sectors
XLK|Technology Select
XLF|Financial Select
XLV|Health Care Select
XLE|Energy Select
XLY|Consumer Discretionary Select
XLP|Consumer Staples Select
XLI|Industrial Select
XLB|Materials Select
XLU|Utilities Select
XLC|Communication Services Select
SMH|VanEck Semiconductors
SOXX|iShares Semiconductors
IGV|iShares Software
KRE|SPDR Regional Banking
XBI|SPDR Biotech
IBB|iShares Biotechnology
XOP|SPDR Oil & Gas E&P
OIH|VanEck Oil Services
XHB|SPDR Homebuilders
XRT|SPDR Retail
IYT|iShares Transportation
ITA|iShares Aerospace & Defense
#Factors & style
IWF|Russell 1000 Growth
IWD|Russell 1000 Value
VUG|Vanguard Growth
VTV|Vanguard Value
IWO|Russell 2000 Growth
IWN|Russell 2000 Value
MTUM|MSCI USA Momentum
QUAL|MSCI USA Quality
VLUE|MSCI USA Value
USMV|MSCI USA Min Volatility
SPLV|S&P 500 Low Volatility
SPHB|S&P 500 High Beta
SCHD|Schwab US Dividend
VIG|Vanguard Dividend Appreciation
DVY|iShares Select Dividend
NOBL|S&P 500 Dividend Aristocrats
COWZ|US Cash Cows 100
#International developed
EFA|MSCI EAFE
IEFA|iShares Core MSCI EAFE
VEA|Vanguard Developed Markets
VGK|Vanguard FTSE Europe
EZU|MSCI Eurozone
SCZ|MSCI EAFE Small-Cap
ACWI|MSCI ACWI
VXUS|Vanguard Total International
VEU|Vanguard All-World ex-US
#Emerging markets
EEM|MSCI Emerging Markets
IEMG|iShares Core MSCI EM
VWO|Vanguard Emerging Markets
EMXC|MSCI EM ex China
#Country
EWJ|MSCI Japan
DXJ|Japan Hedged Equity
FXI|China Large-Cap
MCHI|MSCI China
KWEB|China Internet
INDA|MSCI India
EWT|MSCI Taiwan
EWY|MSCI South Korea
EWZ|MSCI Brazil
EWW|MSCI Mexico
EWC|MSCI Canada
EWU|MSCI United Kingdom
EWG|MSCI Germany
EWQ|MSCI France
EWL|MSCI Switzerland
EWA|MSCI Australia
EWH|MSCI Hong Kong
EWS|MSCI Singapore
EZA|MSCI South Africa
TUR|MSCI Turkey
KSA|MSCI Saudi Arabia
EIS|MSCI Israel
#Treasuries
BIL|1-3 Month T-Bill
SGOV|0-3 Month Treasury
SHV|Short Treasury
SHY|1-3 Year Treasury
IEI|3-7 Year Treasury
IEF|7-10 Year Treasury
TLT|20+ Year Treasury
EDV|Extended Duration Treasury
GOVT|US Treasury Bond
TIP|TIPS Bond
#Credit
LQD|Investment Grade Corporate
VCIT|Intermediate-Term Corporate
VCSH|Short-Term Corporate
HYG|High Yield Corporate
JNK|SPDR High Yield
USHY|Broad USD High Yield
ANGL|Fallen Angel High Yield
BKLN|Senior Loan
EMB|EM USD Bonds
#Aggregate & other bonds
AGG|Core US Aggregate
BND|Vanguard Total Bond
BNDX|Vanguard Total International Bond
MUB|National Muni Bond
MBB|MBS Bond
FLOT|Floating Rate Bond
JPST|Ultra-Short Income
PFF|Preferred & Income
#Commodities
GLD|SPDR Gold
IAU|iShares Gold
SLV|iShares Silver
PPLT|Platinum
GDX|Gold Miners
GDXJ|Junior Gold Miners
USO|US Oil Fund
BNO|Brent Oil Fund
UNG|US Natural Gas
DBC|Commodity Index
PDBC|Optimum Yield Commodity
DBA|Agriculture Fund
CPER|Copper Index
COPX|Copper Miners
URA|Uranium
CORN|Corn Fund
WEAT|Wheat Fund
#Currencies
UUP|US Dollar Bullish
UDN|US Dollar Bearish
FXE|Euro Trust
FXY|Japanese Yen Trust
FXB|British Pound Trust
FXF|Swiss Franc Trust
FXC|Canadian Dollar Trust
FXA|Australian Dollar Trust
#Real estate
VNQ|Vanguard Real Estate
XLRE|Real Estate Select
IYR|iShares US Real Estate
SCHH|Schwab US REIT
REM|Mortgage Real Estate
VNQI|Global ex-US Real Estate
#Thematic
ARKK|ARK Innovation
ICLN|Global Clean Energy
QCLN|Clean Edge Green Energy
TAN|Solar
LIT|Lithium & Battery Tech
BOTZ|Robotics & AI
ROBO|Robotics & Automation
AIQ|AI & Technology
CIBR|Cybersecurity
SKYY|Cloud Computing
FINX|FinTech
BLOK|Blockchain
DRIV|Autonomous & EV
PAVE|US Infrastructure
JETS|Airlines
UFO|Space
#Leveraged & inverse
TQQQ|3x Nasdaq 100
SQQQ|-3x Nasdaq 100
QLD|2x Nasdaq 100
PSQ|-1x Nasdaq 100
UPRO|3x S&P 500
SPXU|-3x S&P 500
SSO|2x S&P 500
SDS|-2x S&P 500
SH|-1x S&P 500
TNA|3x Russell 2000
TZA|-3x Russell 2000
SOXL|3x Semiconductors
SOXS|-3x Semiconductors
TECL|3x Technology
FAS|3x Financials
TMF|3x 20+ Year Treasury
TBT|-2x 20+ Year Treasury
#Volatility
VXX|VIX Short-Term Futures
VIXY|VIX Short-Term (ProShares)
VIXM|VIX Mid-Term Futures
UVXY|1.5x VIX Short-Term
SVXY|-0.5x VIX Short-Term
#Crypto
IBIT|iShares Bitcoin Trust
FBTC|Fidelity Wise Origin Bitcoin
GBTC|Grayscale Bitcoin Trust
ARKB|ARK 21Shares Bitcoin
BITB|Bitwise Bitcoin
BITO|ProShares Bitcoin Futures
BITX|2x Bitcoin Strategy
ETHA|iShares Ethereum Trust
ETHE|Grayscale Ethereum Trust
`;

export interface EtfRow {
  symbol: string;
  name: string;
  category: string;
}

export const ETF_UNIVERSE: EtfRow[] = (() => {
  let category = "";
  const out: EtfRow[] = [];
  for (const line of LIST.split("\n")) {
    if (line.startsWith("#")) category = line.slice(1);
    else if (line.includes("|")) {
      const [symbol, name] = line.split("|");
      out.push({ symbol, name, category });
    }
  }
  return out;
})();
