
'use client';

import { useState, useEffect, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  TableFooter
} from '@/components/ui/table';
import Header from '@/components/layout/header';
import { Printer, Camera, CalendarIcon, RotateCcw } from 'lucide-react';
import { getPartyDetails } from '@/app/lib/parties';
import { format, startOfDay, endOfDay, isToday, subDays } from 'date-fns';
import { useToast } from '@/hooks/use-toast';
import { useRouter } from 'next/navigation';
import { useUserStore } from '@/app/lib/user-store';
import html2canvas from 'html2canvas';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

// Interfaces for both reports
interface Balances {
    [key: string]: number;
}

interface ApiSaleItem {
    profitAmount: number;
    invoiceNumber: string;
    finalCashSettlement: number;
    _id: { $oid: string };
    totalDigitalAmount: number;
    timeCreatedAt: number;
    totalSalesAmount: number;
    totalExpensesAmount: number;
    basePrice: number;
    kitchenSales?: number;
    otherIncome?: string | number;
    otherIncomeNaretion?: string;
}

interface ApiSaleProductItem {
    SKU: string;
    closingStock?: number;
    sales?: number;
    totalSaleAmount?: number;
    profitAmount?: number;
    purchasePrice?: number;
    salePrice?: number;
}

interface ApiProductMasterItem {
    SKU: string;
    purchasePrice?: number;
    stock?: number;
}

interface ApiBankChargeItem {
  date: number | { $numberLong: string };
  toAccount: string;
  amount: number;
  toAccountOpeningBalance: number;
  naration: string;
  fromAccount: string;
  fromAccountOpeningBalance: number;
  shopNumber: string;
  _id: { $oid: string };
}

interface ApiExpenseReportItem {
  expenseDetail: string;
  totalAmount: string;
}

interface PLReportData {
    salesValue: number;
    costOfSales: number;
    kitchenIncome: number;
    shopExpenses: number;
    bankCharges: number;
    billPayments: number;
    officeExpenses: number;
    emptyBottleSales: number;
}


function CashFlowReport({ shopName, token }: { shopName: string | null, token: string | null}) {
    const [balances, setBalances] = useState<Balances>({});
    const [liveBalances, setLiveBalances] = useState<Balances>({});
    const [investAmount, setInvestAmount] = useState(0);
    const [isLoading, setIsLoading] = useState(true);
    const [selectedDate, setSelectedDate] = useState<Date | undefined>(undefined);
    const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
    const [activeReportDate, setActiveReportDate] = useState<Date | null>(null);
    const [isDateLoading, setIsDateLoading] = useState(false);
    const [stockNote, setStockNote] = useState<string | null>(null);
    const { setShopName, setShopNumber } = useUserStore();
    const { toast } = useToast();
    const router = useRouter();

    useEffect(() => {
        const fetchAccountInfo = async () => {
            if (!token) {
                // Don't redirect, just wait for the token to be available.
                // The parent component will handle the main redirect if needed.
                return;
            }

            setIsLoading(true);
            try {
                const response = await fetch('https://tnfl2-cb6ea45c64b3.herokuapp.com/services/account/getAccountInfo', {
                    method: 'GET',
                    headers: { 'Authorization': `Bearer ${token}` }
                });

                if (response.ok) {
                    const data = await response.json();
                    if (data.account && data.account.cashFlow) {
                        setLiveBalances(data.account.cashFlow);
                        setBalances(data.account.cashFlow);
                    } else {
                        throw new Error('Account cashFlow not found in response.');
                    }
                    if (data.account && data.account.investAmount) {
                        setInvestAmount(data.account.investAmount);
                    }
                    if (data.account && data.account.shopName && !shopName) {
                       setShopName(data.account.shopName);
                    }
                    const sNum = data.account?.shopNumber ?? data.account?.shopNo ?? data?.shopNumber;
                    if (sNum !== undefined && sNum !== null) {
                       setShopNumber(sNum);
                    }
                } else {
                    if (response.status === 401) {
                        toast({
                            variant: "destructive",
                            title: "Session Expired",
                            description: "Please login again.",
                        });
                        sessionStorage.removeItem('accessToken');
                        router.push('/login');
                    } else {
                        throw new Error('Failed to fetch account information');
                    }
                }
            } catch (error: any) {
                toast({
                    variant: "destructive",
                    title: "An Error Occurred",
                    description: error.message || "Could not fetch account information.",
                });
            } finally {
                setIsLoading(false);
            }
        };

        fetchAccountInfo();
    }, [router, setShopName, toast, token, shopName]);

    const parseTxTimestamp = (rawDate: number | { $numberLong: string }): number => {
        if (typeof rawDate === 'object' && rawDate !== null && '$numberLong' in rawDate) {
            return parseInt(rawDate.$numberLong, 10) || 0;
        }
        return typeof rawDate === 'string' ? parseInt(rawDate, 10) || 0 : Number(rawDate) || 0;
    };

    const handleResetToLive = () => {
        setSelectedDate(undefined);
        setActiveReportDate(null);
        setStockNote(null);
        setBalances(liveBalances);
    };

    const handleGetDateReport = async (targetDate?: Date) => {
        const dateToFetch = targetDate ?? selectedDate;
        if (!dateToFetch || isToday(dateToFetch)) {
            setBalances(liveBalances);
            setActiveReportDate(null);
            setStockNote(null);
            toast({
                title: 'Live Balances',
                description: 'Showing live balances for today.',
            });
            return;
        }

        if (!token) {
            router.push('/login');
            return;
        }

        setIsDateLoading(true);
        setStockNote(null);

        try {
            const dayStart = Math.floor(startOfDay(dateToFetch).getTime() / 1000);
            const dayEnd = Math.floor(endOfDay(dateToFetch).getTime() / 1000);
            const nowTime = Math.floor(Date.now() / 1000);
            const lookbackStart = Math.floor(startOfDay(subDays(dateToFetch, 30)).getTime() / 1000);
            const headers = { 'Authorization': `Bearer ${token}` };

            const nonStockAccounts = Object.keys(liveBalances).filter((key) => {
                const lower = key.toLowerCase();
                return lower !== 'stock' && lower !== 'expenses' && lower !== 'addition';
            });

            const salesUrl = `https://tnfl2-cb6ea45c64b3.herokuapp.com/services/sales?startDate=${lookbackStart}&endDate=${dayEnd}`;
            const productMasterUrl = 'https://tnfl2-cb6ea45c64b3.herokuapp.com/services/productmaster';

            const apiCalls = [
                fetch(salesUrl, { method: 'GET', headers }),
                fetch(productMasterUrl, { method: 'GET', headers }),
                ...nonStockAccounts.map((account) =>
                    fetch(
                        `https://tnfl2-cb6ea45c64b3.herokuapp.com/services/cashflow?type=${account}&startDate=${dayEnd + 1}&endDate=${nowTime}`,
                        { method: 'GET', headers }
                    )
                ),
            ];

            const responses = await Promise.all(apiCalls);

            for (const response of responses) {
                if (!response.ok) {
                    if (response.status === 401) {
                        toast({
                            variant: 'destructive',
                            title: 'Session Expired',
                            description: 'Please login again.',
                        });
                        sessionStorage.removeItem('accessToken');
                        router.push('/login');
                        return;
                    }
                    const errorData = await response.json().catch(() => ({}));
                    throw new Error(errorData.message || 'Failed to fetch historical report data.');
                }
            }

            const [salesResponse, pmResponse, ...cashflowResponses] = responses;
            const salesResult: { data?: ApiSaleItem[] } = await salesResponse.json();
            const pmResult: { productList?: ApiProductMasterItem[] } = await pmResponse.json();

            const historicalBalances: Balances = { ...liveBalances };

            for (let i = 0; i < nonStockAccounts.length; i++) {
                const account = nonStockAccounts[i];
                const cfResult: { transactions?: ApiBankChargeItem[] } = await cashflowResponses[i].json();
                const transactions = cfResult.transactions || [];

                if (transactions.length === 0) {
                    historicalBalances[account] = liveBalances[account] ?? 0;
                    continue;
                }

                // Find oldest transaction after dayEnd; for ties, prefer later index (API returns newest-first)
                let firstTx = transactions[transactions.length - 1];
                let firstTs = parseTxTimestamp(firstTx.date);
                for (let j = transactions.length - 2; j >= 0; j--) {
                    const tx = transactions[j];
                    const ts = parseTxTimestamp(tx.date);
                    if (ts < firstTs) {
                        firstTs = ts;
                        firstTx = tx;
                    }
                }

                if (firstTx.fromAccount?.toLowerCase() === account.toLowerCase()) {
                    historicalBalances[account] = firstTx.fromAccountOpeningBalance;
                } else if (firstTx.toAccount?.toLowerCase() === account.toLowerCase()) {
                    historicalBalances[account] = firstTx.toAccountOpeningBalance;
                } else {
                    historicalBalances[account] = liveBalances[account] ?? 0;
                }
            }

            // Compute historical stock value from selected date's sales detail (closingStock * purchasePrice)
            const stockKey = Object.keys(liveBalances).find((k) => k.toLowerCase() === 'stock') || 'stock';
            const candidateSales = (salesResult.data || []).filter((s) => s.timeCreatedAt <= dayEnd);
            let latestSale: ApiSaleItem | null = null;
            for (const s of candidateSales) {
                if (!latestSale || s.timeCreatedAt > latestSale.timeCreatedAt) {
                    latestSale = s;
                }
            }

            const pmPriceMap = new Map<string, number>();
            (pmResult.productList || []).forEach((p) => {
                if (p?.SKU) {
                    pmPriceMap.set(p.SKU.trim().toUpperCase(), Number(p.purchasePrice) || 0);
                }
            });

            if (latestSale) {
                const saleId = typeof latestSale._id === 'string' ? latestSale._id : latestSale._id?.$oid;
                if (!saleId) {
                    throw new Error('Could not determine sale ID for the selected date.');
                }

                const saleDetailResponse = await fetch(
                    `https://tnfl2-cb6ea45c64b3.herokuapp.com/services/sales/id?id=${saleId}`,
                    { method: 'GET', headers }
                );

                if (!saleDetailResponse.ok) {
                    if (saleDetailResponse.status === 401) {
                        toast({
                            variant: 'destructive',
                            title: 'Session Expired',
                            description: 'Please login again.',
                        });
                        sessionStorage.removeItem('accessToken');
                        router.push('/login');
                        return;
                    }
                    const errorData = await saleDetailResponse.json().catch(() => ({}));
                    throw new Error(errorData.message || 'Failed to fetch sale details for stock calculation.');
                }

                const saleDetailResult: { data?: { productList?: ApiSaleProductItem[] } } = await saleDetailResponse.json();
                const productList = saleDetailResult.data?.productList || [];

                let stockValue = 0;
                for (const item of productList) {
                    const closingStock = Number(item.closingStock) || 0;
                    if (closingStock <= 0) continue;

                    let purchasePrice = 0;
                    if (typeof item.purchasePrice === 'number' && item.purchasePrice > 0) {
                        purchasePrice = item.purchasePrice;
                    } else if (
                        Number(item.sales) > 0 &&
                        typeof item.totalSaleAmount === 'number' &&
                        typeof item.profitAmount === 'number'
                    ) {
                        purchasePrice = (item.totalSaleAmount - item.profitAmount) / Number(item.sales);
                    } else {
                        purchasePrice = pmPriceMap.get((item.SKU || '').trim().toUpperCase()) ?? 0;
                    }

                    stockValue += closingStock * purchasePrice;
                }

                historicalBalances[stockKey] = stockValue;

                if (latestSale.timeCreatedAt < dayStart) {
                    setStockNote(
                        `No sale recorded on ${format(dateToFetch, 'dd MMM yyyy')}; stock is calculated from the last sale on ${format(new Date(latestSale.timeCreatedAt * 1000), 'dd MMM yyyy')}.`
                    );
                }
            } else {
                historicalBalances[stockKey] = liveBalances[stockKey] ?? 0;
                setStockNote(
                    `No sales record found within 30 days prior to ${format(dateToFetch, 'dd MMM yyyy')}; showing current live stock.`
                );
            }

            setBalances(historicalBalances);
            setActiveReportDate(dateToFetch);
            toast({
                title: 'Report Loaded',
                description: `Showing closing balances as of ${format(dateToFetch, 'dd MMM yyyy')}.`,
            });
        } catch (error: any) {
            toast({
                variant: 'destructive',
                title: 'An Error Occurred',
                description: error.message || 'Could not fetch historical profit calculation.',
            });
        } finally {
            setIsDateLoading(false);
        }
    };

    const handlePrint = () => {
        const printContent = document.getElementById('report-content-cashflow');
        if (printContent) {
            const originalContents = document.body.innerHTML;
            const dateLabel = activeReportDate
                ? `As of ${format(activeReportDate, 'dd MMM yyyy')}`
                : format(new Date(), 'MMMM-yyyy');
            const header = `
                <div style="text-align: center; margin-bottom: 20px;">
                    <h1 style="font-size: 1.5rem; font-weight: bold; color: #3F51B5;">MONTHLY PROFIT CALCULATION</h1>
                    <h2 style="font-size: 1.25rem; font-weight: 600;">${shopName || "Gobi's Shop"}</h2>
                    <p style="font-size: 1rem;">${dateLabel}</p>
                </div>
            `;
            document.body.innerHTML = header + printContent.innerHTML;
            window.print();
            document.body.innerHTML = originalContents;
            window.location.reload();
        }
    }

    const handleCapture = () => {
        const reportCard = document.getElementById('report-card-cashflow');
        if (reportCard) {
            const stockNoteEl = reportCard.querySelector('#cashflow-stock-note') as HTMLElement | null;
            const buttons = reportCard.querySelectorAll('button');
            if (stockNoteEl) stockNoteEl.style.display = 'none';
            buttons.forEach(btn => btn.style.visibility = 'hidden');

            html2canvas(reportCard, { useCORS: true, scale: 2 })
                .then(canvas => {
                    const link = document.createElement('a');
                    link.download = `monthly-profit-report-cashflow-${format(activeReportDate || new Date(), 'yyyy-MM-dd')}.png`;
                    link.href = canvas.toDataURL('image/png');
                    link.click();
                })
                .finally(() => {
                    if (stockNoteEl) stockNoteEl.style.display = '';
                    buttons.forEach(btn => btn.style.visibility = 'visible');
                });
        }
    }

    const formatCurrency = (amount: number) => {
        if (typeof amount !== 'number' || isNaN(amount)) return '₹ 0';
        return new Intl.NumberFormat('en-IN', {
            style: 'currency',
            currency: 'INR',
            maximumFractionDigits: 0,
        }).format(amount);
    }

    const detailsOrder = ['stock', 'CashInHand', 'CashInOffice'];
    const reportBalances = { ...balances };

    if (reportBalances.readyToCollect !== undefined) {
        reportBalances.CashInOffice = reportBalances.readyToCollect;
    }
    
    const cashInHandKey = Object.keys(reportBalances).find(k => k.toLowerCase() === 'cashinhand');

    const reportDetails = Object.keys(reportBalances)
        .filter(key => {
            const lowerKey = key.toLowerCase();
            if (lowerKey === 'expenses' || lowerKey === 'readytocollect' || lowerKey === 'addition') return false;
            if (lowerKey === 'cashinhand' && key !== cashInHandKey) return false;
            return true;
        })
        .sort((a, b) => {
            const aIndex = detailsOrder.indexOf(a);
            const bIndex = detailsOrder.indexOf(b);
            if (aIndex > -1 && bIndex > -1) return aIndex - bIndex;
            if (aIndex > -1) return -1;
            if (bIndex > -1) return 1;
            if (a.toLowerCase().includes('bank') && !b.toLowerCase().includes('bank')) return 1;
            if (!a.toLowerCase().includes('bank') && b.toLowerCase().includes('bank')) return -1;
            return a.localeCompare(b);
        });

    const closeTotal = reportDetails.reduce((acc, key) => acc + (reportBalances[key] || 0), 0);
    const profit = closeTotal - investAmount;

    const getRowName = (key: string) => {
        if (key === 'CashInOffice') {
            return 'Cash in Office';
        }
        return getPartyDetails(key).name;
    }

    return (
        <Card id="report-card-cashflow">
            <CardHeader id="report-header-cashflow">
                <div className="flex justify-between items-start">
                    <div className="flex-grow"></div>
                    <div className="text-center flex-shrink-0">
                        <CardTitle className="text-xl text-primary font-bold">MONTHLY PROFIT CALCULATION</CardTitle>
                        <CardDescription className="text-lg font-semibold">{shopName || "Gobi's Shop"}</CardDescription>
                        <CardDescription className="text-md">
                            {activeReportDate ? `As of ${format(activeReportDate, 'dd MMM yyyy')}` : format(new Date(), 'MMMM-yyyy')}
                        </CardDescription>
                    </div>
                    <div className="flex-grow flex justify-end gap-2">
                        {activeReportDate && (
                            <Button
                                onClick={handleResetToLive}
                                variant="outline"
                                size="icon"
                                className="print-hidden"
                                title="Reset to Live (Today)"
                                disabled={isDateLoading}
                            >
                                <RotateCcw className="h-5 w-5" />
                            </Button>
                        )}
                        <Popover open={isDatePickerOpen} onOpenChange={setIsDatePickerOpen}>
                            <PopoverTrigger asChild>
                                <Button
                                    variant="outline"
                                    size="icon"
                                    className="print-hidden"
                                    title={activeReportDate ? `As of ${format(activeReportDate, 'dd MMM yyyy')} (click to change)` : 'Select date'}
                                    disabled={isLoading || isDateLoading}
                                >
                                    <CalendarIcon className="h-5 w-5" />
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0" align="end">
                                <Calendar
                                    mode="single"
                                    selected={selectedDate}
                                    onSelect={(date) => {
                                        setSelectedDate(date);
                                        setIsDatePickerOpen(false);
                                        if (date) handleGetDateReport(date);
                                    }}
                                    disabled={{ after: new Date() }}
                                    initialFocus
                                />
                            </PopoverContent>
                        </Popover>
                        <Button onClick={handleCapture} variant="outline" size="icon" className="print-hidden" disabled={isLoading || isDateLoading}>
                            <Camera className="h-5 w-5"/>
                        </Button>
                        <Button onClick={handlePrint} variant="outline" size="icon" className="print-hidden" disabled={isLoading || isDateLoading}>
                            <Printer className="h-5 w-5"/>
                        </Button>
                    </div>
                </div>
            </CardHeader>
            <CardContent id="report-content-cashflow" className="pt-0 bg-background p-6">
                {stockNote && (
                    <p id="cashflow-stock-note" className="text-xs text-muted-foreground text-center mb-3 print:hidden">
                        {stockNote}
                    </p>
                )}
                {isLoading || isDateLoading ? (
                    <div className="h-96 flex items-center justify-center">
                        <p>Loading Report...</p>
                    </div>
                ) : (
                    <Table>
                        <TableHeader className="bg-yellow-300">
                        <TableRow>
                            <TableHead className="font-bold text-black text-lg">DETAILS</TableHead>
                            <TableHead className="text-right font-bold text-black text-lg">OPEN</TableHead>
                            <TableHead className="text-right font-bold text-black text-lg">CLOSE</TableHead>
                        </TableRow>
                        </TableHeader>
                        <TableBody className="text-lg">
                            {reportDetails.map(key => (
                            <TableRow key={key}>
                                <TableCell className="font-medium">{getRowName(key)}</TableCell>
                                <TableCell className="text-right"></TableCell>
                                <TableCell className="text-right font-semibold">{formatCurrency(reportBalances[key] || 0)}</TableCell>
                            </TableRow>
                            ))}
                        </TableBody>
                        <TableFooter className="text-lg font-bold">
                            <TableRow>
                                <TableCell>TOTAL</TableCell>
                                <TableCell className="text-right">{formatCurrency(investAmount)}</TableCell>
                                <TableCell className="text-right">{formatCurrency(closeTotal)}</TableCell>
                            </TableRow>
                            <TableRow className="bg-green-200">
                                <TableCell>Total Profit</TableCell>
                                <TableCell></TableCell>
                                <TableCell className="text-right text-green-700">{formatCurrency(profit)}</TableCell>
                            </TableRow>
                        </TableFooter>
                    </Table>
                )}
            </CardContent>
        </Card>
    );
}

function PLStatementReport({ shopName, token }: { shopName: string | null, token: string | null }) {
    const [isLoading, setIsLoading] = useState(false);
    const [reportData, setReportData] = useState<PLReportData | null>(null);
    const { toast } = useToast();
    const router = useRouter();
    
    const [startDate, setStartDate] = useState<Date | undefined>();
    const [endDate, setEndDate] = useState<Date | undefined>();
    const [isStartDatePickerOpen, setIsStartDatePickerOpen] = useState(false);
    const [isEndDatePickerOpen, setIsEndDatePickerOpen] = useState(false);
    const [tallyNarration, setTallyNarration] = useState('');
    const [tallyAmount, setTallyAmount] = useState<string>('');
    const [isCapturing, setIsCapturing] = useState(false);
    const [otherIncomeTallyNarration, setOtherIncomeTallyNarration] = useState('');
    const [otherIncomeTallyAmount, setOtherIncomeTallyAmount] = useState<string>('');

    const balances = useMemo(() => {
        const fetchBalances = async () => {
            if (!token) return {};
            try {
                const response = await fetch('https://tnfl2-cb6ea45c64b3.herokuapp.com/services/account/getAccountInfo', {
                    method: 'GET',
                    headers: { 'Authorization': `Bearer ${token}` }
                });

                if (response.ok) {
                    const data = await response.json();
                    return data.account?.cashFlow || {};
                }
            } catch (error) {
                console.error("Failed to fetch balances for P&L", error);
            }
            return {};
        };
        return fetchBalances();
    }, [token]);

    const handlePrint = () => {
        const printContent = document.getElementById('report-content-pl');
        if (printContent) {
            const originalContents = document.body.innerHTML;
            const header = `
                <div style="text-align: center; margin-bottom: 20px;">
                    <h1 style="font-size: 1.5rem; font-weight: bold; color: #1E3A8A;">${shopName || 'THENDRAL CLUB THIRUMAYAM'}</h1>
                    <p style="font-size: 1.25rem;">Statement for ${startDate ? format(startDate, 'MMM yyyy') : 'selected period'}</p>
                </div>
            `;
            document.body.innerHTML = header + printContent.innerHTML;
            window.print();
            document.body.innerHTML = originalContents;
            window.location.reload();
        }
    }

    const handleCapture = async () => {
        const reportCard = document.getElementById('report-card-pl');
        if (reportCard) {
            setIsCapturing(true);
            // Give React time to re-render
            await new Promise(resolve => setTimeout(resolve, 100));

            const datePicker = reportCard.querySelector('#pl-date-picker-container');
            const buttons = reportCard.querySelectorAll('button');
            
            if(datePicker) (datePicker as HTMLElement).style.display = 'none';
            buttons.forEach(btn => btn.style.visibility = 'hidden');

            try {
                const canvas = await html2canvas(reportCard, { useCORS: true, scale: 4 });
                const link = document.createElement('a');
                link.download = `pl-statement-${format(new Date(), 'yyyy-MM-dd')}.png`;
                link.href = canvas.toDataURL('image/png');
                link.click();
            } finally {
                if(datePicker) (datePicker as HTMLElement).style.display = 'flex';
                buttons.forEach(btn => btn.style.visibility = 'visible');
                setIsCapturing(false);
            }
        }
    }

    const handleGetReport = async () => {
        if (!startDate || !endDate) {
            toast({
                variant: 'destructive',
                title: 'Invalid Date Range',
                description: 'Please select a start and end date.',
            });
            return;
        }

        if (endDate < startDate) {
            toast({
                variant: 'destructive',
                title: 'Invalid Date Range',
                description: 'End date cannot be before the start date.',
            });
            return;
        }

        setIsLoading(true);
        setReportData(null);
        
        if (!token) {
            router.push('/login');
            setIsLoading(false);
            return;
        }

        try {
            const fromTime = Math.floor(startOfDay(startDate).getTime() / 1000);
            const toTime = Math.floor(endOfDay(endDate).getTime() / 1000);
            
            const salesUrl = `https://tnfl2-cb6ea45c64b3.herokuapp.com/services/sales?startDate=${fromTime}&endDate=${toTime}`;
            const expensesUrl = `https://tnfl2-cb6ea45c64b3.herokuapp.com/services/expenses/expensesReport?fromTime=${fromTime}&toTime=${toTime}`;
            const headers = { 'Authorization': `Bearer ${token}` };

            const resolvedBalances = await balances;
            const accountKeys = Object.keys(resolvedBalances);
            
            const apiCalls = [
              fetch(salesUrl, { method: 'GET', headers }),
              fetch(expensesUrl, { method: 'GET', headers }),
            ];
            
            accountKeys.forEach(account => {
                const cashflowUrl = `https://tnfl2-cb6ea45c64b3.herokuapp.com/services/cashflow?type=${account}&startDate=${fromTime}&endDate=${toTime}`;
                apiCalls.push(fetch(cashflowUrl, { method: 'GET', headers }));
            });

            const responses = await Promise.all(apiCalls);

            for (const response of responses) {
                if (!response.ok) {
                    if (response.status === 401) {
                        toast({
                            variant: "destructive",
                            title: "Session Expired",
                            description: "Please login again.",
                        });
                        sessionStorage.removeItem('accessToken');
                        router.push('/login');
                        return;
                    }
                    const errorData = await response.json();
                    throw new Error(errorData.message || 'Failed to fetch report data');
                }
            }

            const [salesResponse, expensesResponse, ...cashflowResponses] = responses;
            
            const salesResult: { data: ApiSaleItem[] } = await salesResponse.json();
            const expensesResult: { data: ApiExpenseReportItem[] } = await expensesResponse.json();
            
            let totalBankCharges = 0;
            let totalBillPayments = 0;
            let totalOfficeExpenses = 0;
            
            for (const res of cashflowResponses) {
                const cashflowResult: { transactions: ApiBankChargeItem[] } = await res.json();
                
                cashflowResult.transactions.forEach(tx => {
                    const naration = tx.naration?.toUpperCase() || '';
                    if (naration.includes('CHARGE')) totalBankCharges += tx.amount;
                    if (naration.includes('BILL')) totalBillPayments += tx.amount;
                    if (naration.includes('OFFICE EXP')) totalOfficeExpenses += tx.amount;
                });
            }

            const salesValue = salesResult.data.reduce((sum, item) => sum + item.totalSalesAmount, 0);
            const costOfSales = salesResult.data.reduce((sum, item) => sum + item.basePrice, 0);
            const kitchenIncome = salesResult.data.reduce((sum, item) => sum + (item.kitchenSales || 0), 0);
            const emptyBottleSales = salesResult.data.reduce((sum, item) => {
                if (item.otherIncomeNaretion?.toUpperCase().includes('EMPTY BOTTLE')) {
                    const income = (typeof item.otherIncome === 'string') ? parseFloat(item.otherIncome) : item.otherIncome;
                    return sum + ( (income && !isNaN(income)) ? income : 0);
                }
                return sum;
            }, 0);
            
            const filteredExpenses = expensesResult.data.filter(
              item => !item.expenseDetail.toLowerCase().includes("taken amount")
            );

            const shopExpenses = filteredExpenses.reduce((sum, item) => sum + parseFloat(item.totalAmount), 0);

            setReportData({ 
                salesValue, 
                costOfSales, 
                kitchenIncome, 
                shopExpenses, 
                bankCharges: totalBankCharges, 
                billPayments: totalBillPayments, 
                officeExpenses: totalOfficeExpenses,
                emptyBottleSales: emptyBottleSales
            });

            toast({
                title: 'Report Generated',
                description: 'P&L statement has been fetched.',
            });

        } catch (error: any) {
            toast({
                variant: "destructive",
                title: "An Error Occurred",
                description: error.message || 'Could not fetch P&L data.',
            });
        } finally {
            setIsLoading(false);
        }
    }

    const formatNumber = (num: number) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(num);

    const SectionHeader = ({ children, value }: { children: React.ReactNode, value?: number }) => (
        <TableRow className="bg-blue-100">
            <TableCell colSpan={value ? 3: 4} className="font-extrabold text-blue-900 text-2xl">{children}</TableCell>
            {value != null && <TableCell className="text-right font-extrabold text-blue-900 text-2xl">{formatNumber(value)}</TableCell>}
        </TableRow>
    );
    
    const TotalRow = ({ label, value, isDebit = false, isCredit = false }: { label: string, value: number, isDebit?: boolean, isCredit?: boolean }) => (
         <TableRow className="bg-gray-200 font-extrabold text-2xl">
            <TableCell colSpan={isDebit ? 2 : 3} className="text-right">{label}</TableCell>
            {isDebit && <TableCell className="text-right">{formatNumber(value)}</TableCell>}
            {isCredit && <TableCell className="text-right">{formatNumber(value)}</TableCell>}
            {!isDebit && !isCredit && <TableCell colSpan={1}></TableCell>}
        </TableRow>
    );

    const NetProfitRow = ({label, value}: {label: string, value: number}) => (
        <TableRow className="bg-blue-900 text-white font-extrabold text-3xl">
            <TableCell colSpan={3} className="text-right">{label}</TableCell>
            <TableCell className="text-right">{formatNumber(value)}</TableCell>
        </TableRow>
    );
    
    const salesValue = reportData?.salesValue ?? 0;
    const costOfSales = reportData?.costOfSales ?? 0;
    const grossProfit = salesValue - costOfSales;
    const kitchenIncome = reportData?.kitchenIncome ?? 0;
    const emptyBottleSales = reportData?.emptyBottleSales ?? 0;
    const otherIncomeTallyAmtNum = parseFloat(otherIncomeTallyAmount) || 0;
    const totalIncome = grossProfit + kitchenIncome + emptyBottleSales + otherIncomeTallyAmtNum;
    const shopExpenses = reportData?.shopExpenses ?? 0;
    const bankCharges = reportData?.bankCharges ?? 0;
    const billPayments = reportData?.billPayments ?? 0;
    const officeExpenses = reportData?.officeExpenses ?? 0;
    const tallyAmtNum = parseFloat(tallyAmount) || 0;
    const totalExpenses = shopExpenses + bankCharges + billPayments + officeExpenses + tallyAmtNum;
    const netProfit = totalIncome - totalExpenses;

    return (
        <Card id="report-card-pl" className="border-0 shadow-none">
            <CardHeader id="report-header-pl" className="text-center bg-blue-900 text-white rounded-t-lg py-4">
                <div className="flex justify-between items-start">
                    <div className="flex-grow"></div>
                    <div className="text-center">
                        <CardTitle className="text-2xl font-bold">{shopName || 'THENDRAL CLUB THIRUMAYAM'}</CardTitle>
                        <CardDescription className="text-lg text-blue-200">
                        {startDate ? `Statement for ${format(startDate, 'MMM yyyy')}`: 'P&L Statement'}
                        </CardDescription>
                    </div>
                    <div className="flex-grow flex justify-end gap-2 print-hidden">
                        <Button onClick={handleCapture} variant="outline" size="icon" className="bg-transparent text-white hover:bg-white/20" disabled={isLoading || !reportData}>
                            <Camera className="h-5 w-5"/>
                        </Button>
                        <Button onClick={handlePrint} variant="outline" size="icon" className="bg-transparent text-white hover:bg-white/20" disabled={isLoading || !reportData}>
                            <Printer className="h-5 w-5"/>
                        </Button>
                    </div>
                </div>
                <div id="pl-date-picker-container" className="p-4 bg-background text-foreground print-hidden flex items-center justify-center">
                    <div className="flex flex-wrap gap-4 items-end">
                        <div className="grid gap-2">
                        <Label htmlFor="start-date-pl">Start Date</Label>
                        <Popover open={isStartDatePickerOpen} onOpenChange={setIsStartDatePickerOpen}>
                            <PopoverTrigger asChild>
                            <Button
                                id="start-date-pl"
                                variant={"outline"}
                                className={cn(
                                "w-[240px] justify-start text-left font-normal",
                                !startDate && "text-muted-foreground"
                                )}
                                disabled={isLoading}
                            >
                                <CalendarIcon className="mr-2 h-4 w-4" />
                                {startDate ? format(startDate, "yyyy-MM-dd") : <span>Select Date</span>}
                            </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0 z-[101]">
                                <Calendar
                                mode="single"
                                selected={startDate}
                                onSelect={(date) => {
                                    setStartDate(date);
                                    setIsStartDatePickerOpen(false);
                                }}
                                initialFocus
                                />
                            </PopoverContent>
                        </Popover>
                        </div>
                        <div className="grid gap-2">
                        <Label htmlFor="end-date-pl">End Date</Label>
                        <Popover open={isEndDatePickerOpen} onOpenChange={setIsEndDatePickerOpen}>
                            <PopoverTrigger asChild>
                            <Button
                                id="end-date-pl"
                                variant={"outline"}
                                className={cn(
                                "w-[240px] justify-start text-left font-normal",
                                !endDate && "text-muted-foreground"
                                )}
                                disabled={isLoading}
                            >
                                <CalendarIcon className="mr-2 h-4 w-4" />
                                {endDate ? format(endDate, "yyyy-MM-dd") : <span>Select Date</span>}
                            </Button>
                            </PopoverTrigger>
                                <PopoverContent className="w-auto p-0 z-[101]">
                                <Calendar
                                    mode="single"
                                    selected={endDate}
                                    onSelect={(date) => {
                                    setEndDate(date);
                                    setIsEndDatePickerOpen(false);
                                    }}
                                    disabled={startDate ? { before: startDate } : undefined}
                                    initialFocus
                                />
                                </PopoverContent>
                        </Popover>
                        </div>
                        <Button onClick={handleGetReport} disabled={isLoading || !startDate || !endDate}>
                        {isLoading ? 'Getting Report...' : 'Get Report'}
                        </Button>
                    </div>
                </div>
            </CardHeader>
            <CardContent id="report-content-pl" className="p-0">
                {isLoading ? (
                    <div className="h-96 flex items-center justify-center">
                        <p>Loading Report...</p>
                    </div>
                ) : !reportData ? (
                    <div className="h-96 flex items-center justify-center text-muted-foreground">
                        <p>Select a date range and click "Get Report" to view the P&L Statement.</p>
                    </div>
                ) : (
                    <Table>
                        <TableHeader>
                            <TableRow className="bg-blue-200">
                                <TableHead className="w-[5%] text-2xl font-extrabold">S.No</TableHead>
                                <TableHead className="text-2xl font-extrabold">Particulars</TableHead>
                                <TableHead className="text-right w-[20%] text-2xl font-extrabold">Debit</TableHead>
                                <TableHead className="text-right w-[20%] text-2xl font-extrabold">Credit</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody className="text-2xl font-bold">
                            <TableRow>
                                <TableCell rowSpan={2} className="font-extrabold align-top pt-6 text-2xl">LIQUOR</TableCell>
                                <TableCell>
                                    <span className="font-extrabold">A) Sales Value</span>
                                    <p className="text-base text-muted-foreground font-medium">(TOTAL SALES AMOUNT)</p>
                                </TableCell>
                                <TableCell></TableCell>
                                <TableCell className="text-right">{formatNumber(salesValue)}</TableCell>
                            </TableRow>
                            <TableRow>
                                <TableCell>
                                <span className="font-extrabold">B) Cost of Sales</span>
                                    <p className="text-base text-muted-foreground font-medium">(PURCHASE VALUE)</p>
                                </TableCell>
                                <TableCell className="text-right">{formatNumber(costOfSales)}</TableCell>
                                <TableCell></TableCell>
                            </TableRow>
                            
                            <SectionHeader value={grossProfit}>GROSS PROFIT</SectionHeader>

                            <SectionHeader>C) OTHER INCOME</SectionHeader>
                            <TableRow>
                                <TableCell>1</TableCell>
                                <TableCell>Kitchen Income</TableCell>
                                <TableCell></TableCell>
                                <TableCell className="text-right">{formatNumber(kitchenIncome)}</TableCell>
                            </TableRow>
                            <TableRow>
                                <TableCell>2</TableCell>
                                <TableCell>Empty Bottle Sales</TableCell>
                                <TableCell></TableCell>
                                <TableCell className="text-right">{formatNumber(emptyBottleSales)}</TableCell>
                            </TableRow>
                            {(!isCapturing || otherIncomeTallyAmtNum !== 0) && (
                                <TableRow>
                                    <TableCell>3</TableCell>
                                    <TableCell>
                                        <div className="flex items-center">
                                            <div className="flex-grow">
                                                <Input 
                                                    placeholder="Naration" 
                                                    value={otherIncomeTallyNarration} 
                                                    onChange={(e) => setOtherIncomeTallyNarration(e.target.value)}
                                                    className={cn("h-10 text-2xl font-bold print:hidden", isCapturing && "hidden")}
                                                />
                                                <span className={cn("text-2xl font-bold hidden print:block", isCapturing && "block")}>
                                                    {otherIncomeTallyNarration}
                                                </span>
                                            </div>
                                        </div>
                                    </TableCell>
                                    <TableCell></TableCell>
                                    <TableCell className="text-right">
                                        <div className="flex justify-end">
                                            <Input 
                                                type="text"
                                                inputMode="decimal"
                                                placeholder="Amount" 
                                                value={otherIncomeTallyAmount} 
                                                onChange={(e) => {
                                                    const val = e.target.value;
                                                    if (val === '' || /^\d*\.?\d*$/.test(val)) {
                                                        setOtherIncomeTallyAmount(val);
                                                    }
                                                }}
                                                className={cn("h-10 text-2xl font-bold text-right print:hidden", isCapturing && "hidden")}
                                            />
                                            <span className={cn("text-2xl font-bold hidden print:block", isCapturing && "block")}>
                                                {otherIncomeTallyAmount}
                                            </span>
                                        </div>
                                    </TableCell>
                                </TableRow>
                            )}
                            <TotalRow label="TOTAL INCOME" value={totalIncome} isCredit />
                            
                            <SectionHeader>D) OTHER EXPENSES</SectionHeader>
                            <TableRow>
                                <TableCell>1</TableCell>
                                <TableCell>Shop Expenses</TableCell>
                                <TableCell className="text-right">{formatNumber(shopExpenses)}</TableCell>
                                <TableCell></TableCell>
                            </TableRow>
                            <TableRow>
                                <TableCell>2</TableCell>
                                <TableCell>Bank Charges</TableCell>
                                <TableCell className="text-right">{formatNumber(bankCharges)}</TableCell>
                                <TableCell></TableCell>
                            </TableRow>
                            <TableRow>
                                <TableCell>3</TableCell>
                                <TableCell>Bill Payment</TableCell>
                                <TableCell className="text-right">{formatNumber(billPayments)}</TableCell>
                                <TableCell></TableCell>
                            </TableRow>
                            <TableRow>
                                <TableCell>4</TableCell>
                                <TableCell>Office Expense</TableCell>
                                <TableCell className="text-right">{formatNumber(officeExpenses)}</TableCell>
                                <TableCell></TableCell>
                            </TableRow>
                            {(!isCapturing || tallyAmtNum !== 0) && (
                                <TableRow>
                                    <TableCell>5</TableCell>
                                    <TableCell>
                                        <div className="flex items-center">
                                            <div className="flex-grow">
                                                <Input 
                                                    placeholder="Naration" 
                                                    value={tallyNarration} 
                                                    onChange={(e) => setTallyNarration(e.target.value)}
                                                    className={cn("h-10 text-2xl font-bold print:hidden", isCapturing && "hidden")}
                                                />
                                                <span className={cn("text-2xl font-bold hidden print:block", isCapturing && "block")}>
                                                    {tallyNarration}
                                                </span>
                                            </div>
                                        </div>
                                    </TableCell>
                                    <TableCell className="text-right">
                                        <div className="flex justify-end">
                                            <Input 
                                                type="text"
                                                inputMode="decimal"
                                                placeholder="Amount" 
                                                value={tallyAmount} 
                                                onChange={(e) => {
                                                    const val = e.target.value;
                                                    if (val === '' || /^\d*\.?\d*$/.test(val)) {
                                                        setTallyAmount(val);
                                                    }
                                                }}
                                                className={cn("h-10 text-2xl font-bold text-right print:hidden", isCapturing && "hidden")}
                                            />
                                            <span className={cn("text-2xl font-bold hidden print:block", isCapturing && "block")}>
                                                {tallyAmount}
                                            </span>
                                        </div>
                                    </TableCell>
                                    <TableCell></TableCell>
                                </TableRow>
                            )}
                            <TotalRow label="TOTAL EXPENSES" value={totalExpenses} isDebit />

                        </TableBody>
                        <TableFooter>
                            <NetProfitRow label="NET PROFIT" value={netProfit} />
                        </TableFooter>
                    </Table>
                )}
            </CardContent>
        </Card>
    );
}

export default function ReportsPage() {
    const { shopName } = useUserStore();
    const [token, setToken] = useState<string|null>(null);
    const router = useRouter();

    useEffect(() => {
        const t = sessionStorage.getItem('accessToken');
        if (!t) {
            router.push('/login');
        } else {
            setToken(t);
        }
    }, [router]);

    return (
        <div className="flex flex-col min-h-screen bg-background">
            <Header />
            <main className="flex-1 container mx-auto p-4 md:p-8">
                <Tabs defaultValue="profit-calculation" className="w-full">
                    <TabsList className="grid w-full grid-cols-2">
                        <TabsTrigger value="profit-calculation">Profit Calculation</TabsTrigger>
                        <TabsTrigger value="pl-statement">P&L Statement</TabsTrigger>
                    </TabsList>
                    <TabsContent value="profit-calculation">
                        <div className="pt-4">
                            <CashFlowReport shopName={shopName} token={token} />
                        </div>
                    </TabsContent>
                    <TabsContent value="pl-statement">
                        <div className="pt-4">
                            <PLStatementReport shopName={shopName} token={token} />
                        </div>
                    </TabsContent>
                </Tabs>
            </main>
        </div>
    );
}
