
'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useRouter } from 'next/navigation';
import { useToast } from "@/hooks/use-toast";
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Calendar } from '@/components/ui/calendar';
import { Progress } from '@/components/ui/progress';
import Link from 'next/link';
import { CalendarIcon, Sheet, Check, ChevronsUpDown, Loader2, KeyRound, Database, Trash2, RefreshCw, ArrowUpRight, ArrowDownRight, AlertCircle, Save, Layers, GitMerge, Plus, Upload, Download } from 'lucide-react';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { useUserStore, isShopThree } from '@/app/lib/user-store';
import Header from '@/components/layout/header';
import { extractTextFromInvoiceFile, parseTasmacOcrText } from '@/lib/invoice-ocr';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";

interface ProductMasterItem {
  SKU: string;
  stock: number;
  purchasePrice: number;
  [key: string]: any;
}

interface PurchaseItem {
  srNo: string;
  brandName: string;
  packSize: string;
  qty: string; // This is the case quantity
  calculatedQty: number; // This is the bottle quantity
  rate?: string;
  addedValue?: string;
  itemPrice?: number;
  taxRate?: number;
  customTaxPercent?: number;
  customPackQty?: number;
  totalValue: string;
  numericTotalValue: number;
  matchStatus: 'found' | 'not found';
  apiSku?: string;
  matchedProduct?: ProductMasterItem;
  tasmacBrandName?: string;
  tasmacPackSize?: string;
}

interface MergeDialogData {
  sku: string;
  indices: number[];
  items: PurchaseItem[];
  mergedPreview: PurchaseItem;
}

interface PriceUpdateEntry {
  sku: string;
  brandName: string;
  packSize?: string;
  oldPrice: number | null;
  newPrice: number;
  diff: number;
  percentDiff: number;
  hasDiff: boolean;
}

interface DuplicateGroup {
  key: string;
  sku: string;
  packSize: string;
  price: number;
  indices: number[];
  items: PurchaseItem[];
}

interface ProductMasterResponse {
  productList: ProductMasterItem[];
  [key: string]: any;
}

interface AccountInfoResponse {
    account: {
        shopName?: string;
        sheetLink?: string;
        tasmac?: {
            userName?: string;
            password?: string;
        };
        tasmacCredentials?: {
            userName?: string;
            password?: string;
        };
        tasmacUserName?: string;
        tasmacPassword?: string;
        [key: string]: any;
    }
}

export default function PurchasePage() {
  const [pastedData, setPastedData] = useState('');
  const [parsedItems, setParsedItems] = useState<PurchaseItem[]>([]);
  const [productMaster, setProductMaster] = useState<ProductMasterResponse | null>(null);
  const router = useRouter();
  const { toast } = useToast();
  const [billNumber, setBillNumber] = useState('');
  const [billDate, setBillDate] = useState<Date | undefined>(new Date());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { shopName, setShopName, shopNumber, setShopNumber } = useUserStore();
  const [actualBillValue, setActualBillValue] = useState<string>('');
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
  const [sheetLink, setSheetLink] = useState<string | null>(null);
  const [openPopoverIndex, setOpenPopoverIndex] = useState<number | null>(null);
  const [openRatePopoverIndex, setOpenRatePopoverIndex] = useState<number | null>(null);
  const [updatingPriceIndex, setUpdatingPriceIndex] = useState<number | null>(null);

  const [isFetchDialogOpen, setIsFetchDialogOpen] = useState(false);
  const [tasmacUsername, setTasmacUsername] = useState('');
  const [tasmacPassword, setTasmacPassword] = useState('');
  const [tasmacIdentifier, setTasmacIdentifier] = useState('');
  const [tasmacOtp, setTasmacOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpSessionToken, setOtpSessionToken] = useState('');
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [otpCountdown, setOtpCountdown] = useState(0);
  const [tasmacCookie, setTasmacCookie] = useState('');
  const [fetchMode, setFetchMode] = useState<'otp' | 'cookie'>('otp');
  const [tasmacDate, setTasmacDate] = useState('');
  const [isFetchingTasmac, setIsFetchingTasmac] = useState(false);
  const [isSavingCredentials, setIsSavingCredentials] = useState(false);
  const [routeThroughLocal, setRouteThroughLocal] = useState(false);
  const [localPort, setLocalPort] = useState('9002');
  const [skuMappings, setSkuMappings] = useState<Record<string, string>>({});
  const [isMappingDialogOpen, setIsMappingDialogOpen] = useState(false);
  const [mappingSheetTab, setMappingSheetTab] = useState('Mapping');
  const [isSyncingSheet, setIsSyncingSheet] = useState(false);
  const [pastedMappingData, setPastedMappingData] = useState('');
  const [mergeDialogData, setMergeDialogData] = useState<MergeDialogData | null>(null);

  const [isUpdatePricesDialogOpen, setIsUpdatePricesDialogOpen] = useState(false);
  const [isUpdatingAllPrices, setIsUpdatingAllPrices] = useState(false);
  const [updateAllProgress, setUpdateAllProgress] = useState({ current: 0, total: 0 });
  const [updateOnlyChangedPrices, setUpdateOnlyChangedPrices] = useState(true);

  const [createProductRowIndex, setCreateProductRowIndex] = useState<number | null>(null);
  const [isCreatingProduct, setIsCreatingProduct] = useState(false);
  const [isOcrProcessing, setIsOcrProcessing] = useState(false);
  const [ocrStatus, setOcrStatus] = useState('');
  const invoiceFileInputRef = useRef<HTMLInputElement | null>(null);
  const mappingFileInputRef = useRef<HTMLInputElement | null>(null);
  const [newProductForm, setNewProductForm] = useState({
    SKU: '',
    category: 'Liquor',
    brand: '',
    size: '',
    purchasePrice: '',
    salePrice: '',
    profitAmount: '',
    stock: '0',
  });

  // Load saved credentials / cookies / routing preference on mount
  useEffect(() => {
    const savedId = localStorage.getItem('tasmac_identifier');
    if (savedId) {
      setTasmacIdentifier(savedId);
      setTasmacUsername(savedId);
    }
    const savedCookie = localStorage.getItem('tasmac_cookie');
    if (savedCookie) {
      setTasmacCookie(savedCookie);
    }
    const savedRouteLocal = localStorage.getItem('tasmac_route_local');
    if (savedRouteLocal !== null) {
      setRouteThroughLocal(savedRouteLocal === 'true');
    } else {
      setRouteThroughLocal(false);
    }
  }, []);

  // OTP Countdown timer
  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (otpCountdown > 0) {
      timer = setTimeout(() => setOtpCountdown((c) => c - 1), 1000);
    }
    return () => clearTimeout(timer);
  }, [otpCountdown]);

  const handleSaveTasmacIdentifier = async () => {
    const idToSave = (tasmacIdentifier || tasmacUsername).trim();
    if (!idToSave) {
      toast({
        variant: "destructive",
        title: "Validation Error",
        description: "Please enter your TASMAC Mobile Number or Username to save.",
      });
      return;
    }

    localStorage.setItem('tasmac_identifier', idToSave);

    const token = sessionStorage.getItem('accessToken');
    if (token) {
      setIsSavingCredentials(true);
      try {
        await fetch('https://tnfl2-cb6ea45c64b3.herokuapp.com/services/account/tasmacCredentials', {
          method: 'PUT',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            userName: idToSave,
            password: 'OTP_AUTH',
          }),
        });
      } catch (e) {
        // Local storage already saved
      } finally {
        setIsSavingCredentials(false);
      }
    }

    toast({
      title: "Saved",
      description: "TASMAC Mobile Number / Username saved successfully.",
    });
  };

  const handleSaveTasmacCredentials = handleSaveTasmacIdentifier;

  const getMappingKey = (brand: string, size: string) => {
    const cleanBrand = brand.trim().replace(/\s+/g, ' ').replace(/-/g, ' ').toUpperCase();
    const cleanSize = size.trim().replace(/\s+/g, '').toUpperCase();
    return `${cleanBrand}--${cleanSize}`;
  };

  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const idToUse = (tasmacIdentifier || tasmacUsername).trim();
    if (!idToUse) {
      toast({
        variant: "destructive",
        title: "Validation Error",
        description: "Please enter your TASMAC Mobile Number or Username.",
      });
      return;
    }

    setIsSendingOtp(true);
    try {
      const fetchUrl = routeThroughLocal
        ? `http://localhost:${localPort}/api/fetch-tasmac`
        : '/api/fetch-tasmac';

      const response = await fetch(fetchUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'send-otp',
          identifier: idToUse,
        }),
      });

      const result = await response.json();
      if (response.ok && result.success) {
        setOtpSessionToken(result.sessionToken);
        setOtpSent(true);
        setOtpCountdown(45);
        setTasmacOtp('');
        toast({
          title: "OTP Sent!",
          description: result.message || "Please check your mobile phone for the OTP.",
        });
        localStorage.setItem('tasmac_identifier', idToUse);
      } else {
        throw new Error(result.error || 'Failed to send OTP.');
      }
    } catch (error: any) {
      let desc = error.message || "Could not request OTP from TASMAC.";
      if (routeThroughLocal && (error.message === 'Failed to fetch' || error.name === 'TypeError')) {
        desc = `Could not connect to local server on port ${localPort}. Ensure 'npm run dev' is running, or uncheck 'Route through client machine'.`;
      } else if (desc.includes('ETIMEDOUT') || desc.includes('timed out')) {
        desc = "Connection to TASMAC server timed out. TASMAC firewall may be blocking cloud IP ranges. You can check 'Route through client machine' or use the Session Cookie tab.";
      }
      toast({
        variant: "destructive",
        title: "Send OTP Failed",
        description: desc,
      });
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleVerifyOtpAndFetch = async (e: React.FormEvent) => {
    e.preventDefault();

    if (fetchMode === 'cookie') {
      return handleFetchByCookie();
    }

    if (!tasmacOtp || tasmacOtp.trim().length < 4) {
      toast({
        variant: "destructive",
        title: "Validation Error",
        description: "Please enter the 6-digit OTP received on your mobile.",
      });
      return;
    }

    if (!otpSessionToken) {
      toast({
        variant: "destructive",
        title: "Session Expired",
        description: "Please click 'Send OTP' again to receive a fresh code.",
      });
      return;
    }

    setIsFetchingTasmac(true);
    try {
      const fetchUrl = routeThroughLocal 
        ? `http://localhost:${localPort}/api/fetch-tasmac`
        : '/api/fetch-tasmac';

      const response = await fetch(fetchUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'verify-otp',
          sessionToken: otpSessionToken,
          otp: tasmacOtp.trim(),
          targetDate: tasmacDate || undefined,
        }),
      });

      const result = await response.json();

      if (response.ok && result.success) {
        toast({
          title: "Data Fetched Successfully",
          description: `Successfully fetched indent ${result.data.indentNo} details.`,
        });

        setPastedData(result.data.tsv);
        setBillNumber('');
        setActualBillValue(result.data.netAmount.toString());

        if (result.sessionCookie) {
          localStorage.setItem('tasmac_cookie', result.sessionCookie);
          setTasmacCookie(result.sessionCookie);
        }

        if (result.data.indentDate) {
          const parts = result.data.indentDate.split('/');
          if (parts.length === 3) {
            const day = parseInt(parts[0], 10);
            const month = parseInt(parts[1], 10) - 1;
            const year = parseInt(parts[2], 10);
            const parsedDate = new Date(year, month, day);
            if (!isNaN(parsedDate.getTime())) {
              setBillDate(parsedDate);
            }
          }
        }

        setIsFetchDialogOpen(false);
        setTasmacDate('');
        setOtpSent(false);
        setTasmacOtp('');
        setOtpSessionToken('');
      } else {
        throw new Error(result.error || 'Failed to fetch data from TASMAC.');
      }
    } catch (error: any) {
      let desc = error.message || "An unexpected error occurred during fetch.";
      if (routeThroughLocal && (error.message === 'Failed to fetch' || error.name === 'TypeError')) {
        desc = `Could not connect to your local server on port ${localPort}. Please ensure you have run 'npm run dev' on your computer (port 9002), or uncheck the 'Route through client machine' checkbox to try using the Vercel server.`;
      } else if (desc.includes('ETIMEDOUT') || desc.includes('timed out')) {
        desc = "Connection to TASMAC server timed out. TASMAC firewall may be blocking cloud IP ranges. You can check 'Route through client machine' or use the Session Cookie tab.";
      }
      toast({
        variant: "destructive",
        title: "Fetch Failed",
        description: desc,
      });
    } finally {
      setIsFetchingTasmac(false);
    }
  };

  const handleFetchByCookie = async () => {
    if (!tasmacCookie || !tasmacCookie.trim()) {
      toast({
        variant: "destructive",
        title: "Validation Error",
        description: "Please paste your TASMAC Cookie header.",
      });
      return;
    }

    setIsFetchingTasmac(true);
    try {
      const fetchUrl = routeThroughLocal 
        ? `http://localhost:${localPort}/api/fetch-tasmac`
        : '/api/fetch-tasmac';

      const response = await fetch(fetchUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'fetch-by-cookie',
          cookie: tasmacCookie.trim(),
          targetDate: tasmacDate || undefined,
        }),
      });

      const result = await response.json();

      if (response.ok && result.success) {
        toast({
          title: "Data Fetched Successfully",
          description: `Successfully fetched indent ${result.data.indentNo} details.`,
        });

        setPastedData(result.data.tsv);
        setBillNumber('');
        setActualBillValue(result.data.netAmount.toString());

        localStorage.setItem('tasmac_cookie', tasmacCookie.trim());

        if (result.data.indentDate) {
          const parts = result.data.indentDate.split('/');
          if (parts.length === 3) {
            const day = parseInt(parts[0], 10);
            const month = parseInt(parts[1], 10) - 1;
            const year = parseInt(parts[2], 10);
            const parsedDate = new Date(year, month, day);
            if (!isNaN(parsedDate.getTime())) {
              setBillDate(parsedDate);
            }
          }
        }

        setIsFetchDialogOpen(false);
        setTasmacDate('');
      } else {
        throw new Error(result.error || 'Failed to fetch data from TASMAC.');
      }
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Fetch Failed",
        description: error.message || "An unexpected error occurred during fetch.",
      });
    } finally {
      setIsFetchingTasmac(false);
    }
  };

  const handleFetchTasmac = handleVerifyOtpAndFetch;

  const fetchData = async () => {
    const token = sessionStorage.getItem('accessToken');
    if (!token) {
      router.push('/login');
      return;
    }

    try {
        const [productResponse, accountResponse] = await Promise.all([
             fetch('https://tnfl2-cb6ea45c64b3.herokuapp.com/services/productmaster', {
                method: 'GET',
                headers: { 'Authorization': `Bearer ${token}` }
            }),
            fetch('https://tnfl2-cb6ea45c64b3.herokuapp.com/services/account/getAccountInfo', {
                method: 'GET',
                headers: { 'Authorization': `Bearer ${token}` }
            })
        ]);

        if (productResponse.ok) {
            const data = await productResponse.json();
            if (data?.productList && Array.isArray(data.productList)) {
                const seen = new Set<string>();
                data.productList = data.productList.filter((p: any) => {
                    if (!p?.SKU) return false;
                    if (seen.has(p.SKU)) return false;
                    seen.add(p.SKU);
                    return true;
                });
            }
            setProductMaster(data || {});
        } else {
            if(productResponse.status === 401) throw new Error('Session Expired');
            throw new Error('Failed to fetch product master');
        }

        if (accountResponse.ok) {
            const data: AccountInfoResponse = await accountResponse.json();
            if (data.account) {
                 if (data.account.shopName) {
                    setShopName(data.account.shopName);
                }
                const sNum = data.account.shopNumber ?? data.account.shopNo ?? (data as any).shopNumber;
                if (sNum !== undefined && sNum !== null) {
                    setShopNumber(sNum);
                }
                if (data.account.sheetLink) {
                    setSheetLink(data.account.sheetLink);
                }
                const tasmacCreds = data.account.tasmac || data.account.tasmacCredentials;
                if (tasmacCreds) {
                    if (tasmacCreds.userName) {
                        setTasmacUsername(tasmacCreds.userName);
                        setTasmacIdentifier((prev) => prev || tasmacCreds.userName || '');
                    }
                    if (tasmacCreds.password) {
                        setTasmacPassword(tasmacCreds.password);
                    }
                } else {
                    if (data.account.tasmacUserName) {
                        setTasmacUsername(data.account.tasmacUserName);
                        setTasmacIdentifier((prev) => prev || data.account.tasmacUserName || '');
                    }
                    if (data.account.tasmacPassword) {
                        setTasmacPassword(data.account.tasmacPassword);
                    }
                }
            }
        } else {
             if(accountResponse.status === 401) throw new Error('Session Expired');
             throw new Error('Failed to fetch account info');
        }

    } catch (error: any) {
        if (error.message === 'Session Expired') {
            toast({
                variant: "destructive",
                title: "Session Expired",
                description: "Please login again.",
            });
            sessionStorage.removeItem('accessToken');
            router.push('/login');
        } else {
            toast({
                variant: "destructive",
                title: "An Error Occurred",
                description: error.message || "Could not fetch required data.",
            });
        }
    }
  };

  useEffect(() => {
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const key = `tasmac_sku_mappings_${shopName || 'default'}`;
      const saved = localStorage.getItem(key);
      if (saved) {
        setSkuMappings(JSON.parse(saved));
      } else {
        setSkuMappings({});
      }
    }
  }, [shopName]);

  const getPackSizeNumber = (packSize: string): number => {
    const size = packSize.toUpperCase();
    if (size.includes('180ML') || size.includes('180 ML')) return 48;
    if (size.includes('375ML') || size.includes('375 ML') || size.includes('200ML') || size.includes('200 ML')) return 24;
    if (size.includes('750ML') || size.includes('750 ML') || size.includes('700ML') || size.includes('700 ML') || size.includes('650ML') || size.includes('650 ML')) return 12;
    if (size.includes('1000ML') || size.includes('1000 ML') || size.includes('1LTR') || size.includes('1 LTR')) return 9;
    if (size.includes('325ML') || size.includes('325 ML') || size.includes('500ML') || size.includes('500 ML') || size.includes('330ML') || size.includes('330 ML')) return 24;
    
    // Numeric fallback if packSize is just number e.g. "180", "375"
    const numMatch = size.match(/\d+/);
    if (numMatch) {
      const num = parseInt(numMatch[0], 10);
      if (num === 180) return 48;
      if (num === 375 || num === 200 || num === 325 || num === 500 || num === 330) return 24;
      if (num === 750 || num === 700 || num === 650) return 12;
      if (num === 1000) return 9;
    }
    return 1;
  };

  const getItemTaxRate = (
    brandName?: string,
    tasmacBrandName?: string,
    apiSku?: string,
    matchedProduct?: ProductMasterItem
  ): number => {
    // 1. Check matched product's brand / category property
    const productBrand = (matchedProduct?.brand || matchedProduct?.category || matchedProduct?.group || '').toString().trim().toUpperCase();
    if (productBrand === 'BEER' || productBrand.includes('BEER')) return 2.60;
    if (productBrand === 'WINE' || productBrand.includes('WINE')) return 2.50;

    // 2. Check all relevant names for keywords
    const allNames = `${brandName || ''} ${tasmacBrandName || ''} ${apiSku || ''} ${matchedProduct?.SKU || ''}`.toUpperCase();

    // Check for Beer keywords (Beer: 260%)
    if (/\b(BEER|LAGER|DRAUGHT|ALE|STOUT|PILSNER)\b/i.test(allNames) || allNames.includes('BEER')) {
      return 2.60;
    }

    // Check for Wine keywords (Wine: 250%)
    if (/\b(WINE|PORT)\b/i.test(allNames) || allNames.includes('WINE')) {
      return 2.50;
    }

    // 3. Default: Remaining liquor (Brandy, Whisky, Rum, Vodka, etc.) is 220%
    return 2.20;
  };

  const calculateItemPrice = (
    addedValue: string | number | undefined,
    rate: string | number | undefined,
    packSize: string,
    taxRate: number = 2.20,
    customTaxPercent?: number,
    customPackQty?: number
  ): number => {
    const avNum = typeof addedValue === 'number' ? addedValue : (parseFloat(String(addedValue || '').replace(/,/g, '')) || 0);
    const rateNum = typeof rate === 'number' ? rate : (parseFloat(String(rate || '').replace(/,/g, '')) || 0);
    const packSizeNum = (typeof customPackQty === 'number' && customPackQty > 0) ? customPackQty : getPackSizeNumber(packSize);

    if (packSizeNum <= 0) return 0;
    if (avNum === 0 && rateNum === 0) return 0;

    let base = 0;
    if (avNum === 0) {
      // When Added Value is 0.00, Tax Rate is calculated on Rate (default 58% or user customTaxPercent)
      const taxPercentValue = typeof customTaxPercent === 'number' ? customTaxPercent : 58;
      const taxMultiplier = taxPercentValue / 100;
      base = ((rateNum * taxMultiplier) + rateNum) / packSizeNum;
    } else {
      // Formula: =(((Rate1 * Tax) + Rate2) / PackQty) * 2% + (((Rate1 * Tax) + Rate2) / PackQty) + 10.20
      // Rate 1 = Added Value (from API)
      // Rate 2 = Rate (from API)
      // Tax = dynamic (Beer: 260% = 2.60, Wine: 250% = 2.50, Remaining Liquor: 220% = 2.20)
      base = ((avNum * taxRate) + rateNum) / packSizeNum;
    }

    return (base * 0.02) + base + 10.20;
  };

  const getCalculatedQty = (packSize: string, caseQtyVal: string | number, customPackQty?: number): number => {
    let calculatedQty = 0;
    const caseQtyStr = typeof caseQtyVal === 'number' ? caseQtyVal.toString() : caseQtyVal;
    if (caseQtyStr && caseQtyStr.trim() !== '') {
        const packSizeNum = (typeof customPackQty === 'number' && customPackQty > 0) ? customPackQty : getPackSizeNumber(packSize);
        const qtyTrimmed = caseQtyStr.trim();
        if (qtyTrimmed.includes('.')) {
            const parts = qtyTrimmed.split('.');
            const intPart = parseInt(parts[0], 10) || 0;
            const decPart = parseInt(parts[1], 10) || 0;
            calculatedQty = (intPart * packSizeNum) + decPart;
        } else {
            const caseQty = parseFloat(qtyTrimmed);
            if (!isNaN(caseQty)) {
                calculatedQty = caseQty * packSizeNum;
            }
        }
    }
    return calculatedQty;
  };

  const processData = () => {
    if (!pastedData) {
        setParsedItems([]);
        return;
    };

    const lines = pastedData.trim().split('\n');
    const items: PurchaseItem[] = [];
    const parsedRows: string[][] = [];

    // Skip header line if present
    const startIndex = lines[0].toLowerCase().includes('brand name') ? 1 : 0;

    for (let i = startIndex; i < lines.length; i++) {
        let columns = lines[i].split('\t'); // Assuming tab-separated values
        if (columns.length === 1 && lines[i].includes('  ')) {
            columns = lines[i].split(/ {2,}|\t/).map(c => c.trim());
        }
        if (columns.length >= 7) {
            parsedRows.push(columns);
        }
    }

    // Fallback: parse single-line / PDF copy-pasted TASMAC indent text
    if (parsedRows.length === 0) {
        const cleanedText = pastedData
            .replace(/\(C\)\s*Copyright\s+\d{4}\s+Tamil Nadu State Marketing Corporation[\s\S]*?https?:\/\/\S+\s+\d+\/\d+/gi, ' ')
            .replace(/\s+/g, ' ')
            .trim();

        const rowRegex = /(?:^|\s)(\d{1,3})\s+([A-Za-z0-9].*?)\s+(\d+\s*(?:ml|ltr|l))\s+([\d,]+(?:\.\d+)?)\s+([\d,]+(?:\.\d+)?)\s+([\d,]+(?:\.\d+)?)\s+([\d,]+(?:\.\d+)?)(?=\s|$)/gi;
        let match: RegExpExecArray | null;
        while ((match = rowRegex.exec(cleanedText)) !== null) {
            parsedRows.push([
                match[1],
                match[2],
                match[3],
                match[4],
                match[5],
                match[6],
                match[7],
            ]);
        }
    }

    for (let i = 0; i < parsedRows.length; i++) {
        const columns = parsedRows[i];

        if (columns.length >= 7) { // We need at least 7 columns to get Total Value
            const srNo = columns[0]?.trim();
            const brandName = columns[1]?.trim();
            const packSize = columns[2]?.trim();
            const rate = columns[3]?.trim();
            const qty = columns[4]?.trim(); 
            const addedValue = columns[5]?.trim();
            let totalValue = columns[6]?.trim();
            let numericTotalValue = 0;

            if (srNo && brandName && packSize && qty && totalValue) {
                
                const calculatedQty = getCalculatedQty(packSize, qty);

                const sizeValue = packSize.toLowerCase().replace('ml', '').trim();
                const normalizedBrandName = brandName.trim().replace(/-/g, ' ');
                const skuToMatch = `${normalizedBrandName.toUpperCase()}-${sizeValue}ML`;
                
                // Lookup mapped SKU
                const mappingKey = getMappingKey(brandName, packSize);
                const mappedSku = skuMappings[mappingKey];

                let matchStatus: 'found' | 'not found' = 'not found';
                let matchedSku: string | undefined = undefined;
                let matchedProduct: ProductMasterItem | undefined = undefined;

                if (productMaster && productMaster.productList) {
                    const foundProduct = productMaster.productList.find((product: any) => {
                        if (mappedSku) {
                            // 1. Direct match
                            if (product.SKU.toUpperCase() === mappedSku.toUpperCase()) return true;
                            // 2. Match with dashes normalized
                            const normProductSku = product.SKU.replace(/-/g, ' ').toUpperCase();
                            const normMappedSku = mappedSku.replace(/-/g, ' ').toUpperCase();
                            if (normProductSku === normMappedSku) return true;
                            // 3. Match by appending size suffix if mappedSku doesn't have it
                            const suffix = `${sizeValue.toUpperCase()}ML`;
                            const mappedSkuWithSuffix = mappedSku.toUpperCase().endsWith(suffix)
                                ? mappedSku
                                : `${mappedSku}-${suffix}`;
                            
                            const normMappedSkuWithSuffix = mappedSkuWithSuffix.replace(/-/g, ' ').toUpperCase();
                            if (normProductSku === normMappedSkuWithSuffix) return true;
                            
                            return false;
                        }
                        const normalizedApiSku = product.SKU.replace(/-/g, ' ');
                        return normalizedApiSku.toUpperCase() === skuToMatch.replace(/-/g, ' ');
                    });

                    if (foundProduct) {
                        matchStatus = 'found';
                        matchedSku = foundProduct.SKU;
                        matchedProduct = foundProduct;
                    }
                }
                
                const avNum = parseFloat(String(addedValue || '').replace(/,/g, '')) || 0;
                const isZeroAddedValue = avNum === 0;
                const customTaxPercent = isZeroAddedValue ? 58 : undefined;

                const taxRate = getItemTaxRate(matchedSku || brandName, brandName, matchedSku, matchedProduct);
                const itemPrice = calculateItemPrice(addedValue, rate, packSize, taxRate, customTaxPercent);

                const unitPrice = itemPrice > 0 ? itemPrice : (matchedProduct?.purchasePrice || 0);
                if (unitPrice > 0 && calculatedQty > 0) {
                    const calculatedTotal = calculatedQty * unitPrice;
                    totalValue = new Intl.NumberFormat('en-IN', {
                        style: 'currency',
                        currency: 'INR',
                    }).format(calculatedTotal);
                    numericTotalValue = calculatedTotal;
                }

                items.push({
                    srNo,
                    brandName: matchedSku || brandName,
                    packSize,
                    qty,
                    calculatedQty,
                    rate,
                    addedValue,
                    itemPrice,
                    taxRate,
                    customTaxPercent,
                    totalValue,
                    numericTotalValue,
                    matchStatus,
                    apiSku: matchedSku,
                    matchedProduct,
                    tasmacBrandName: brandName,
                    tasmacPackSize: packSize
                });
            }
        }
    }
    setParsedItems(items);
  };
  
  useEffect(() => {
    processData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pastedData, productMaster, skuMappings]);

  const handleTaxPercentChange = (index: number, newPercentStr: string) => {
    const newPercent = parseFloat(newPercentStr);

    setParsedItems(prevItems => {
        const newItems = [...prevItems];
        const item = newItems[index];

        const parsedPercent = isNaN(newPercent) ? 0 : newPercent;
        const newItemPrice = calculateItemPrice(item.addedValue, item.rate, item.packSize, item.taxRate, parsedPercent, item.customPackQty);
        const unitPrice = newItemPrice > 0 ? newItemPrice : (item.matchedProduct?.purchasePrice || 0);
        const newNumericTotalValue = unitPrice * item.calculatedQty;

        newItems[index] = {
            ...item,
            customTaxPercent: isNaN(newPercent) ? undefined : newPercent,
            itemPrice: newItemPrice,
            numericTotalValue: newNumericTotalValue,
            totalValue: new Intl.NumberFormat('en-IN', {
                style: 'currency',
                currency: 'INR',
            }).format(newNumericTotalValue),
        };
        
        return newItems;
    });
  };

  const handlePackQtyChange = (index: number, newPackQtyStr: string) => {
    const newPackQty = parseInt(newPackQtyStr, 10);

    setParsedItems(prevItems => {
        const newItems = [...prevItems];
        const item = newItems[index];

        if (isNaN(newPackQty) || newPackQty <= 0) {
            newItems[index] = {
                ...item,
                customPackQty: 0,
            };
            return newItems;
        }

        const newCalculatedQty = getCalculatedQty(item.packSize, item.qty, newPackQty);
        const newItemPrice = calculateItemPrice(item.addedValue, item.rate, item.packSize, item.taxRate, item.customTaxPercent, newPackQty);
        const unitPrice = newItemPrice > 0 ? newItemPrice : (item.matchedProduct?.purchasePrice || 0);
        const newNumericTotalValue = unitPrice * newCalculatedQty;

        newItems[index] = {
            ...item,
            customPackQty: newPackQty,
            calculatedQty: newCalculatedQty,
            itemPrice: newItemPrice,
            numericTotalValue: newNumericTotalValue,
            totalValue: new Intl.NumberFormat('en-IN', {
                style: 'currency',
                currency: 'INR',
            }).format(newNumericTotalValue),
        };

        return newItems;
    });
  };

  const handleBottleQtyChange = (index: number, newBottleQtyStr: string) => {
    const newBottleQty = parseFloat(newBottleQtyStr);
    if (isNaN(newBottleQty)) return;

    setParsedItems(prevItems => {
        const newItems = [...prevItems];
        const item = newItems[index];

        const packSizeNum = (item.customPackQty && item.customPackQty > 0) ? item.customPackQty : getPackSizeNumber(item.packSize);
        let newCaseQtyStr = '0';
        if (packSizeNum > 0) {
            const wholeCases = Math.floor(newBottleQty / packSizeNum);
            const looseBottles = newBottleQty % packSizeNum;
            newCaseQtyStr = looseBottles > 0 ? `${wholeCases}.${looseBottles}` : wholeCases.toString();
        }
        
        const unitPrice = (item.itemPrice && item.itemPrice > 0) ? item.itemPrice : (item.matchedProduct?.purchasePrice || 0);
        const newNumericTotalValue = unitPrice * newBottleQty;

        newItems[index] = {
            ...item,
            qty: newCaseQtyStr, // case qty
            calculatedQty: newBottleQty, // bottle qty
            numericTotalValue: newNumericTotalValue,
            totalValue: new Intl.NumberFormat('en-IN', {
                style: 'currency',
                currency: 'INR',
            }).format(newNumericTotalValue),
        };
        
        return newItems;
    });
  };

  const extractMl = (str: string): string => {
    if (!str) return '';
    const match = str.toUpperCase().match(/(\d+)\s*ML/);
    if (match) return match[1];
    const numMatch = str.match(/\d+/);
    return numMatch ? numMatch[0] : '';
  };

  const computeMergedItem = (itemsToMerge: PurchaseItem[]): PurchaseItem => {
    const baseItem = itemsToMerge[0];
    const matchedItem = itemsToMerge.find(it => it.matchStatus === 'found') || baseItem;
    const itemWithPrice = itemsToMerge.find(it => it.itemPrice && it.itemPrice > 0) || matchedItem;

    const customPackQty = itemWithPrice.customPackQty ?? baseItem.customPackQty;
    const packSizeNum = (customPackQty && customPackQty > 0) ? customPackQty : getPackSizeNumber(baseItem.packSize);

    let totalBottles = 0;
    let newCaseQtyStr = '0';

    if (packSizeNum > 0) {
      totalBottles = itemsToMerge.reduce((sum, it) => sum + (it.calculatedQty || 0), 0);
      const wholeCases = Math.floor(totalBottles / packSizeNum);
      const looseBottles = totalBottles % packSizeNum;
      newCaseQtyStr = looseBottles > 0 ? `${wholeCases}.${looseBottles}` : wholeCases.toString();
    } else {
      const sumCases = itemsToMerge.reduce((sum, it) => {
        const q = parseFloat(it.qty);
        return sum + (isNaN(q) ? 0 : q);
      }, 0);
      newCaseQtyStr = sumCases.toString();
      totalBottles = itemsToMerge.reduce((sum, it) => sum + (it.calculatedQty || 0), 0) || sumCases;
    }

    const unitPrice = (itemWithPrice.itemPrice && itemWithPrice.itemPrice > 0)
      ? itemWithPrice.itemPrice
      : (matchedItem.matchedProduct?.purchasePrice || 0);

    const numericTotalValue = unitPrice > 0
      ? unitPrice * totalBottles
      : itemsToMerge.reduce((sum, it) => sum + (it.numericTotalValue || 0), 0);

    const totalValue = new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
    }).format(numericTotalValue);

    return {
      ...baseItem,
      brandName: matchedItem.brandName || baseItem.brandName,
      apiSku: matchedItem.apiSku || baseItem.apiSku,
      matchedProduct: matchedItem.matchedProduct || baseItem.matchedProduct,
      matchStatus: matchedItem.matchStatus || baseItem.matchStatus,
      packSize: baseItem.packSize,
      qty: newCaseQtyStr,
      calculatedQty: totalBottles,
      itemPrice: unitPrice > 0 ? unitPrice : baseItem.itemPrice,
      taxRate: itemWithPrice.taxRate ?? baseItem.taxRate,
      customTaxPercent: itemWithPrice.customTaxPercent ?? baseItem.customTaxPercent,
      customPackQty,
      numericTotalValue,
      totalValue,
    };
  };

  const mergeItemsByIndices = (indices: number[], precomputedMergedItem?: PurchaseItem) => {
    if (indices.length <= 1) return;
    const sortedIndices = [...indices].sort((a, b) => a - b);
    const targetIndex = sortedIndices[0];

    setParsedItems(prev => {
      const itemsToMerge = sortedIndices.map(idx => prev[idx]).filter(Boolean);
      const mergedItem = precomputedMergedItem || computeMergedItem(itemsToMerge);
      const next = [...prev];
      next[targetIndex] = mergedItem;
      for (let i = sortedIndices.length - 1; i >= 1; i--) {
        next.splice(sortedIndices[i], 1);
      }
      return next;
    });

    toast({
      title: "Items Merged",
      description: `Merged duplicate rows into a single item. Total Cases: ${precomputedMergedItem?.qty || ''}.`,
    });
  };

  const normalizePackSize = (packSize?: string): string => {
    if (!packSize) return '';
    const upper = packSize.toUpperCase().trim();
    if (upper.includes('1LTR') || upper.includes('1 LTR') || upper.includes('1000ML') || upper.includes('1000 ML')) {
      return '1000ML';
    }
    const ml = extractMl(packSize);
    if (ml) return `${ml}ML`;
    return upper.replace(/\s+/g, '');
  };

  const getItemEffectivePrice = (item: PurchaseItem): number => {
    if (typeof item.itemPrice === 'number' && item.itemPrice > 0) {
      return item.itemPrice;
    }
    if (typeof item.matchedProduct?.purchasePrice === 'number' && item.matchedProduct.purchasePrice > 0) {
      return item.matchedProduct.purchasePrice;
    }
    return 0;
  };

  const getDuplicateGroupKey = (item: PurchaseItem): string => {
    const sku = (item.apiSku || item.brandName || '').trim().toUpperCase();
    if (!sku) return '';
    const packSize = normalizePackSize(item.packSize);
    const price = getItemEffectivePrice(item);
    return `${sku}___${packSize}___${price.toFixed(2)}`;
  };

  const duplicateGroups = useMemo(() => {
    const groups: Record<string, DuplicateGroup> = {};
    parsedItems.forEach((item, idx) => {
      const sku = (item.apiSku || item.brandName || '').trim();
      if (!sku) return;
      const key = getDuplicateGroupKey(item);
      if (!key) return;
      if (!groups[key]) {
        groups[key] = {
          key,
          sku: item.apiSku || item.brandName,
          packSize: item.packSize,
          price: getItemEffectivePrice(item),
          indices: [],
          items: [],
        };
      }
      groups[key].indices.push(idx);
      groups[key].items.push(item);
    });
    return Object.values(groups).filter(g => g.indices.length > 1);
  }, [parsedItems]);

  const duplicateGroupByRowIndex = useMemo(() => {
    const map = new Map<number, DuplicateGroup>();
    duplicateGroups.forEach(g => {
      g.indices.forEach(idx => {
        map.set(idx, g);
      });
    });
    return map;
  }, [duplicateGroups]);

  const handleMergeAllDuplicates = () => {
    if (duplicateGroups.length === 0) return;

    setParsedItems(prev => {
      const toRemove = new Set<number>();
      const next = [...prev];

      duplicateGroups.forEach(group => {
        const sorted = [...group.indices].sort((a, b) => a - b);
        if (sorted.length <= 1) return;
        const targetIdx = sorted[0];
        const itemsToMerge = sorted.map(i => prev[i]).filter(Boolean);
        next[targetIdx] = computeMergedItem(itemsToMerge);
        for (let i = 1; i < sorted.length; i++) {
          toRemove.add(sorted[i]);
        }
      });

      return next.filter((_, idx) => !toRemove.has(idx));
    });

    toast({
      title: "All Duplicates Merged",
      description: `Successfully merged all duplicate items matching the same pack size and price. Cases have been summed.`,
    });
  };

  const handleOpenMergeForGroup = (group: DuplicateGroup) => {
    if (!group || group.indices.length <= 1) return;

    const itemsToMerge = group.indices.map(idx => parsedItems[idx]).filter(Boolean);
    const preview = computeMergedItem(itemsToMerge);

    setMergeDialogData({
      sku: group.sku,
      indices: group.indices,
      items: itemsToMerge,
      mergedPreview: preview,
    });
  };

  const handleConfirmMergeFromDialog = () => {
    if (!mergeDialogData) return;
    mergeItemsByIndices(mergeDialogData.indices, mergeDialogData.mergedPreview);
    setMergeDialogData(null);
  };

  const handleSelectProduct = (index: number, selectedProduct: ProductMasterItem) => {
    const originalItem = parsedItems[index];
    if (originalItem) {
        const rawBrand = originalItem.tasmacBrandName || originalItem.brandName;
        const rawPack = originalItem.tasmacPackSize || originalItem.packSize;

        const originalMl = extractMl(rawPack);
        const selectedMl = extractMl(selectedProduct.SKU);

        if (originalMl && selectedMl && originalMl !== selectedMl) {
            const proceed = window.confirm(
                `Warning: ML Mismatch!\n` +
                `The pasted item size is ${originalMl}ML, but you selected a product of size ${selectedMl}ML ("${selectedProduct.SKU}").\n` +
                `Do you want to proceed with this mapping?`
            );
            if (!proceed) return;
        }

        const mappingKey = getMappingKey(rawBrand, rawPack);
        
        const newMappings = {
            ...skuMappings,
            [mappingKey]: selectedProduct.SKU
        };
        setSkuMappings(newMappings);
        if (typeof window !== 'undefined') {
            const key = `tasmac_sku_mappings_${shopName || 'default'}`;
            localStorage.setItem(key, JSON.stringify(newMappings));
        }
        
        toast({
            title: "Mapping Saved",
            description: `Mapped "${rawBrand}" (${rawPack}) to "${selectedProduct.SKU}".`,
        });
    }

    const skuParts = selectedProduct.SKU.split('-');
    const newPackSize = (skuParts.length > 1 ? skuParts[skuParts.length - 1] : '') || originalItem?.packSize || '';

    const newCalculatedQty = getCalculatedQty(newPackSize, originalItem?.qty || '0', originalItem?.customPackQty);
    const newTaxRate = getItemTaxRate(selectedProduct.SKU, originalItem?.tasmacBrandName, selectedProduct.SKU, selectedProduct);
    const newItemPrice = calculateItemPrice(originalItem?.addedValue, originalItem?.rate, newPackSize, newTaxRate, originalItem?.customTaxPercent, originalItem?.customPackQty);
    
    const unitPrice = newItemPrice > 0 ? newItemPrice : (selectedProduct.purchasePrice || 0);
    const newNumericTotalValue = unitPrice * newCalculatedQty;

    const updatedItem: PurchaseItem = {
        ...originalItem,
        brandName: selectedProduct.SKU,
        packSize: newPackSize,
        calculatedQty: newCalculatedQty,
        itemPrice: newItemPrice,
        taxRate: newTaxRate,
        customTaxPercent: originalItem?.customTaxPercent,
        customPackQty: originalItem?.customPackQty,
        numericTotalValue: newNumericTotalValue,
        totalValue: new Intl.NumberFormat('en-IN', {
            style: 'currency',
            currency: 'INR',
        }).format(newNumericTotalValue),
        matchStatus: 'found',
        apiSku: selectedProduct.SKU,
        matchedProduct: selectedProduct
    };

    setParsedItems(prevItems => {
        const newItems = [...prevItems];
        newItems[index] = updatedItem;
        return newItems;
    });
    setOpenPopoverIndex(null);

    // Check for duplicate items with the newly mapped SKU, pack size, and price
    const duplicateIndices: number[] = [];
    const updatedKey = getDuplicateGroupKey(updatedItem);
    parsedItems.forEach((it, idx) => {
      if (idx === index) return;
      const key = getDuplicateGroupKey(it);
      if (key && key === updatedKey) {
        duplicateIndices.push(idx);
      }
    });

    if (duplicateIndices.length > 0) {
      const allIndices = [...duplicateIndices, index].sort((a, b) => a - b);
      const itemsToMerge = allIndices.map(idx => idx === index ? updatedItem : parsedItems[idx]);
      const preview = computeMergedItem(itemsToMerge);

      setMergeDialogData({
        sku: selectedProduct.SKU,
        indices: allIndices,
        items: itemsToMerge,
        mergedPreview: preview,
      });
    }
  };

  const handleOpenCreateProduct = (index: number) => {
    const item = parsedItems[index];
    if (!item) return;

    const rawName = (item.tasmacBrandName || item.brandName || '').trim();
    const upperName = rawName.toUpperCase();
    const cleanSize = (item.packSize || '').toUpperCase().replace(/\s+/g, '');

    let category = 'Liquor';
    if (/\b(BEER|LAGER|DRAUGHT|ALE|STOUT|PILSNER)\b/i.test(upperName) || upperName.includes('BEER')) {
      category = 'Beer';
    } else if (/\b(WINE|PORT)\b/i.test(upperName) || upperName.includes('WINE')) {
      category = 'Wine';
    }

    let brand = '';
    if (upperName.includes('BRANDY')) brand = 'BRANDY';
    else if (upperName.includes('WHISKY') || upperName.includes('WHISKEY') || upperName.includes('SCOTCH')) brand = 'WHISKY';
    else if (upperName.includes('RUM')) brand = 'RUM';
    else if (upperName.includes('VODKA')) brand = 'VODKA';
    else if (upperName.includes('GIN')) brand = 'GIN';
    else if (upperName.includes('BEER')) brand = 'BEER';
    else if (upperName.includes('WINE')) brand = 'WINE';

    const defaultPurchasePrice = item.itemPrice && item.itemPrice > 0 ? item.itemPrice.toFixed(2) : '';

    setNewProductForm({
      SKU: rawName,
      category,
      brand,
      size: cleanSize,
      purchasePrice: defaultPurchasePrice,
      salePrice: '',
      profitAmount: '',
      stock: '0',
    });
    setCreateProductRowIndex(index);
  };

  const salePriceSuggestion = useMemo(() => {
    if (createProductRowIndex === null || !productMaster?.productList?.length) return null;

    const normalizeBaseName = (str: string) =>
      str
        .toUpperCase()
        .replace(/[-_]/g, ' ')
        .replace(/\b\d+\s*(ML|LTR|L)\b/gi, '')
        .replace(/[^A-Z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const targetBase = normalizeBaseName(newProductForm.SKU);
    const targetMl = parseInt(extractMl(newProductForm.size), 10);
    if (!targetBase || !targetMl || isNaN(targetMl)) return null;

    for (const p of productMaster.productList) {
      if (!p?.SKU) continue;
      const pBase = normalizeBaseName(p.SKU);
      if (pBase !== targetBase) continue;

      const sourceMlStr = extractMl(p.details?.[0]?.size || p.size || p.SKU);
      const sourceMl = parseInt(sourceMlStr, 10);
      if (!sourceMl || isNaN(sourceMl) || sourceMl === targetMl) continue;

      const rawSalePrice =
        p.salePrice ??
        p.sellingPrice ??
        p.mrp ??
        p.details?.[0]?.salePrice ??
        (typeof p.profitAmount === 'number' && typeof p.purchasePrice === 'number'
          ? p.purchasePrice + p.profitAmount
          : undefined);

      const sourceSalePrice = typeof rawSalePrice === 'number' ? rawSalePrice : parseFloat(String(rawSalePrice || ''));
      if (!sourceSalePrice || isNaN(sourceSalePrice) || sourceSalePrice <= 0) continue;

      const standardFactor: Record<number, number> = { 180: 1, 375: 2, 750: 4 };
      const targetFactor = standardFactor[targetMl];
      const sourceFactor = standardFactor[sourceMl];
      const ratio =
        targetFactor && sourceFactor
          ? targetFactor / sourceFactor
          : targetMl / sourceMl;

      const suggestedPrice = Math.round(sourceSalePrice * ratio);
      return {
        suggestedPrice,
        sourceSku: p.SKU,
        sourceSize: `${sourceMl}ML`,
        sourceSalePrice,
      };
    }

    return null;
  }, [createProductRowIndex, newProductForm.SKU, newProductForm.size, productMaster]);

  const handleCreateProductSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createProductRowIndex === null) return;

    const sku = newProductForm.SKU.trim();
    const category = newProductForm.category.trim();
    const brand = newProductForm.brand.trim();
    const size = newProductForm.size.trim().toUpperCase();
    const purchasePrice = parseFloat(newProductForm.purchasePrice);
    const salePrice = parseFloat(newProductForm.salePrice);
    const profitAmount = parseFloat(newProductForm.profitAmount);
    const stock = parseFloat(newProductForm.stock);

    if (!sku || !category || !brand || !size || isNaN(purchasePrice) || isNaN(salePrice) || isNaN(profitAmount)) {
      toast({
        variant: "destructive",
        title: "Validation Error",
        description: "Please fill in all required product fields with valid numbers.",
      });
      return;
    }

    const token = sessionStorage.getItem('accessToken');
    if (!token) {
      router.push('/login');
      return;
    }

    setIsCreatingProduct(true);
    try {
      const payload = {
        details: [
          {
            size,
            salePrice,
            profitAmount,
            purchasePrice,
            stock: isNaN(stock) ? 0 : stock,
          },
        ],
        SKU: sku,
        category,
        brand,
      };

      const response = await fetch('https://tnfl2-cb6ea45c64b3.herokuapp.com/services/productmaster', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        if (response.status === 401) {
          sessionStorage.removeItem('accessToken');
          router.push('/login');
          return;
        }
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.message || 'Failed to create product.');
      }

      toast({
        title: "Product Created",
        description: `"${sku}" has been added to Product Master.`,
      });

      const createdProduct: ProductMasterItem = {
        SKU: sku,
        stock: isNaN(stock) ? 0 : stock,
        purchasePrice,
        category,
        brand,
      };

      const targetIndex = createProductRowIndex;
      setCreateProductRowIndex(null);
      handleSelectProduct(targetIndex, createdProduct);
      await fetchData();
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Create Product Failed",
        description: error.message || "Could not create product.",
      });
    } finally {
      setIsCreatingProduct(false);
    }
  };

  const handleInvoiceFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsOcrProcessing(true);
    setOcrStatus('Starting OCR...');
    try {
      const rawText = await extractTextFromInvoiceFile(file, (status, pct) => {
        setOcrStatus(pct !== undefined ? `${status} (${pct}%)` : status);
      });
      const parsed = parseTasmacOcrText(rawText);

      if (parsed.invoiceNo) {
        setBillNumber(parsed.invoiceNo);
      }
      if (parsed.invoiceDate) {
        const parts = parsed.invoiceDate.split(/[-\/]/);
        if (parts.length === 3) {
          const day = parseInt(parts[0], 10);
          const month = parseInt(parts[1], 10) - 1;
          const year = parseInt(parts[2], 10);
          const d = new Date(year, month, day);
          if (!isNaN(d.getTime())) {
            setBillDate(d);
          }
        }
      }
      if (parsed.netAmount) {
        setActualBillValue(parsed.netAmount);
      }

      if (parsed.itemCount > 0) {
        setPastedData(parsed.tsvText);
        toast({
          title: "Invoice Parsed (OCR)",
          description: `Extracted ${parsed.itemCount} item(s)${parsed.invoiceNo ? ` from Bill ${parsed.invoiceNo}` : ''}. Please review before submitting.`,
        });
      } else {
        setPastedData(parsed.rawText);
        toast({
          variant: "destructive",
          title: "No Table Rows Detected",
          description: "OCR text was placed in the paste box so you can review or adjust it manually.",
        });
      }
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Invoice Upload Failed",
        description: error.message || "Could not read the uploaded PDF/image.",
      });
    } finally {
      setIsOcrProcessing(false);
      setOcrStatus('');
    }
  };


  const totalQty = parsedItems.reduce((acc, item) => {
    const value = parseFloat(item.qty);
    return acc + (isNaN(value) ? 0 : value);
  }, 0);
  
  const totalValue = parsedItems.reduce((acc, item) => {
    return acc + item.numericTotalValue;
  }, 0);

  const difference = (parseFloat(actualBillValue) || 0) - totalValue;

  const validateDuplicates = (): boolean => {
    if (duplicateGroups.length > 0) {
      const duplicateNames = duplicateGroups.map(g => `${g.sku}${g.packSize ? ` (${g.packSize})` : ''} (${g.indices.length} rows)`).join(', ');
      toast({
        variant: "destructive",
        title: "Duplicate Items Found",
        description: `Please merge duplicate items before submitting: ${duplicateNames}. Use the 'Merge All Duplicates' button above the table.`,
      });
      return false;
    }
    return true;
  };

  const handleSubmitPurchase = async () => {
    if (!billNumber || !billNumber.trim()) {
        toast({
            variant: "destructive",
            title: "Validation Error",
            description: "Please enter Bill Number.",
        });
        return;
    }

    if (!billDate) {
        toast({
            variant: "destructive",
            title: "Validation Error",
            description: "Please select Bill Date.",
        });
        return;
    }
    
    if (!actualBillValue || parseFloat(actualBillValue) <= 0) {
        toast({
            variant: "destructive",
            title: "Validation Error",
            description: "Please enter a valid Actual Bill Value.",
        });
        return;
    }

    if (parsedItems.some(item => item.matchStatus === 'not found')) {
        toast({
            variant: "destructive",
            title: "Validation Error",
            description: "Some items could not be matched. Please correct them before submitting.",
        });
        return;
    }

    if (parsedItems.length === 0) {
        toast({
            variant: "destructive",
            title: "Validation Error",
            description: "There are no items to submit.",
        });
        return;
    }

    const zeroQtyItems = parsedItems.filter(item => !item.calculatedQty || item.calculatedQty <= 0);
    if (zeroQtyItems.length > 0) {
        const itemNames = zeroQtyItems.map(item => item.apiSku || item.brandName).join(', ');
        toast({
            variant: "destructive",
            title: "Validation Error",
            description: `Some items have 0 quantity (${itemNames}). Please enter a valid quantity or remove them before submitting.`,
        });
        return;
    }

    if (!validateDuplicates()) {
        return;
    }
    
    setIsSubmitting(true);
    
    const token = sessionStorage.getItem('accessToken');
    if (!token) {
        router.push('/login');
        setIsSubmitting(false);
        return;
    }

    const finalPurchaseAmount = parseFloat(actualBillValue) > 0 ? parseFloat(actualBillValue) : totalValue;

    const payload = {
        billNo: billNumber,
        purchaseDate: Math.floor(billDate.getTime() / 1000),
        purchaseAmount: Math.round(finalPurchaseAmount),
        totalQuantity: Math.round(totalQty),
        productList: parsedItems.map(item => ({
            SKU: item.apiSku,
            openingStock: Math.round(item.matchedProduct?.stock || 0),
            purchaseStock: Math.round(item.calculatedQty),
            stock: Math.round((item.matchedProduct?.stock || 0) + item.calculatedQty),
            purchaseAmount: Math.round(item.numericTotalValue)
        }))
    };

    try {
        const response = await fetch('https://tnfl2-cb6ea45c64b3.herokuapp.com/services/productmaster', {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(payload)
        });

        if (response.ok) {
            toast({
                title: "Purchase Submitted",
                description: `Bill ${billNumber} has been successfully submitted.`,
            });
            // Reset form
            setPastedData('');
            setParsedItems([]);
            setBillNumber('');
            setBillDate(new Date());
            setActualBillValue('');
            await fetchData();
        } else {
             const errorData = await response.json();
            throw new Error(errorData.message || 'Failed to submit purchase.');
        }

    } catch (error: any) {
        toast({
            variant: "destructive",
            title: "Submission Failed",
            description: error.message || "An unexpected error occurred.",
        });
    } finally {
        setIsSubmitting(false);
    }
  }

  const handleUpdatePurchasePrice = async (item: PurchaseItem, index: number) => {
    const sku = item.apiSku || item.matchedProduct?.SKU;
    if (!sku) {
      toast({
        variant: "destructive",
        title: "Missing SKU",
        description: "Please select or match a valid SKU before updating the purchase price.",
      });
      return;
    }

    if (typeof item.itemPrice !== 'number' || isNaN(item.itemPrice) || item.itemPrice <= 0) {
      toast({
        variant: "destructive",
        title: "Invalid Price",
        description: "TASMAC calculated price is not available for this item.",
      });
      return;
    }

    const token = sessionStorage.getItem('accessToken');
    if (!token) {
      router.push('/login');
      return;
    }

    const calculatedPurchasePrice = parseFloat(item.itemPrice.toFixed(4));

    setUpdatingPriceIndex(index);
    try {
      const response = await fetch('https://tnfl2-cb6ea45c64b3.herokuapp.com/services/productmaster/updatePurchasePrice', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          SKU: sku,
          purchasePrice: calculatedPurchasePrice
        })
      });

      if (response.ok) {
        toast({
          title: "Purchase Price Updated",
          description: `Successfully updated purchase price for "${sku}" to ₹${calculatedPurchasePrice.toFixed(4)}.`,
        });

        // Update productMaster state
        setProductMaster(prev => {
          if (!prev || !prev.productList) return prev;
          const updatedList = prev.productList.map(p => {
            if (p.SKU === sku) {
              return { ...p, purchasePrice: calculatedPurchasePrice };
            }
            return p;
          });
          return { ...prev, productList: updatedList };
        });

        // Update parsedItems state for items matching this SKU
        setParsedItems(prev => {
          return prev.map(pItem => {
            if (pItem.apiSku === sku || pItem.matchedProduct?.SKU === sku) {
              return {
                ...pItem,
                matchedProduct: pItem.matchedProduct ? {
                  ...pItem.matchedProduct,
                  purchasePrice: calculatedPurchasePrice
                } : pItem.matchedProduct
              };
            }
            return pItem;
          });
        });
      } else {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || `Failed to update purchase price (${response.status})`);
      }
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Update Failed",
        description: error.message || "An unexpected error occurred while updating the purchase price.",
      });
    } finally {
      setUpdatingPriceIndex(null);
    }
  };

  const allUpdatableItems = useMemo<PriceUpdateEntry[]>(() => {
    const skuMap = new Map<string, PriceUpdateEntry>();

    parsedItems.forEach(item => {
      const sku = (item.apiSku || item.matchedProduct?.SKU || '').trim();
      if (!sku || typeof item.itemPrice !== 'number' || isNaN(item.itemPrice) || item.itemPrice <= 0) {
        return;
      }

      if (!skuMap.has(sku)) {
        const rawOld = item.matchedProduct?.purchasePrice;
        const oldPrice = typeof rawOld === 'number' && !isNaN(rawOld) ? rawOld : null;
        const newPrice = parseFloat(item.itemPrice.toFixed(4));
        const diff = oldPrice !== null ? (newPrice - oldPrice) : 0;
        const hasDiff = oldPrice === null || Math.abs(diff) >= 0.01;
        const percentDiff = (hasDiff && oldPrice !== null && oldPrice > 0) ? ((diff / oldPrice) * 100) : 0;

        skuMap.set(sku, {
          sku,
          brandName: item.tasmacBrandName || item.brandName || item.matchedProduct?.brand || sku,
          packSize: item.packSize || item.matchedProduct?.size || '',
          oldPrice,
          newPrice,
          diff,
          percentDiff,
          hasDiff,
        });
      }
    });

    return Array.from(skuMap.values());
  }, [parsedItems]);

  const itemsWithPriceDiff = useMemo(() => {
    return allUpdatableItems.filter(item => item.hasDiff);
  }, [allUpdatableItems]);

  const itemsToDisplayForUpdate = useMemo(() => {
    if (itemsWithPriceDiff.length > 0 && updateOnlyChangedPrices) {
      return itemsWithPriceDiff;
    }
    return allUpdatableItems;
  }, [allUpdatableItems, itemsWithPriceDiff, updateOnlyChangedPrices]);

  const handleExecuteUpdateAllPrices = async (targets: PriceUpdateEntry[]) => {
    if (targets.length === 0) return;

    const token = sessionStorage.getItem('accessToken');
    if (!token) {
      router.push('/login');
      return;
    }

    setIsUpdatingAllPrices(true);
    setUpdateAllProgress({ current: 0, total: targets.length });

    const updatedSkuMap = new Map<string, number>();
    let successCount = 0;
    let failCount = 0;

    for (let i = 0; i < targets.length; i++) {
      const item = targets[i];
      setUpdateAllProgress({ current: i + 1, total: targets.length });

      try {
        const response = await fetch('https://tnfl2-cb6ea45c64b3.herokuapp.com/services/productmaster/updatePurchasePrice', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({
            SKU: item.sku,
            purchasePrice: item.newPrice
          })
        });

        if (response.ok) {
          updatedSkuMap.set(item.sku, item.newPrice);
          successCount++;
        } else {
          failCount++;
        }
      } catch (err) {
        failCount++;
      }
    }

    if (updatedSkuMap.size > 0) {
      // Update productMaster state
      setProductMaster(prev => {
        if (!prev || !prev.productList) return prev;
        const updatedList = prev.productList.map(p => {
          if (updatedSkuMap.has(p.SKU)) {
            return { ...p, purchasePrice: updatedSkuMap.get(p.SKU)! };
          }
          return p;
        });
        return { ...prev, productList: updatedList };
      });

      // Update parsedItems state for items matching these SKUs
      setParsedItems(prev => {
        return prev.map(pItem => {
          const sku = pItem.apiSku || pItem.matchedProduct?.SKU;
          if (sku && updatedSkuMap.has(sku)) {
            const newPrice = updatedSkuMap.get(sku)!;
            return {
              ...pItem,
              matchedProduct: pItem.matchedProduct ? {
                ...pItem.matchedProduct,
                purchasePrice: newPrice
              } : pItem.matchedProduct
            };
          }
          return pItem;
        });
      });
    }

    setIsUpdatingAllPrices(false);
    setIsUpdatePricesDialogOpen(false);

    if (failCount === 0) {
      toast({
        title: "Purchase Prices Updated",
        description: `Successfully updated purchase prices for ${successCount} item(s) in Product Master.`,
      });
    } else {
      toast({
        variant: successCount > 0 ? "default" : "destructive",
        title: "Price Update Completed with Warnings",
        description: `Updated ${successCount} item(s). Failed to update ${failCount} item(s).`,
      });
    }
  };


  const parseCSV = (text: string): string[][] => {
    const lines: string[][] = [];
    let row: string[] = [];
    let inQuotes = false;
    let currentToken = '';

    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      const nextChar = text[i + 1];

      if (char === '"') {
        if (inQuotes && nextChar === '"') {
          currentToken += '"';
          i++; // skip next quote
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === ',' && !inQuotes) {
        row.push(currentToken.trim());
        currentToken = '';
      } else if ((char === '\n' || char === '\r') && !inQuotes) {
        if (char === '\r' && nextChar === '\n') {
          i++;
        }
        row.push(currentToken.trim());
        lines.push(row);
        row = [];
        currentToken = '';
      } else {
        currentToken += char;
      }
    }
    if (currentToken || row.length > 0) {
      row.push(currentToken.trim());
      lines.push(row);
    }
    return lines;
  };

  const handleSyncFromGoogleSheet = async () => {
    if (!sheetLink) {
      toast({
        variant: "destructive",
        title: "No Sheet Linked",
        description: "There is no Google Sheet link associated with this account.",
      });
      return;
    }

    const match = sheetLink.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    const spreadsheetId = match ? match[1] : null;

    if (!spreadsheetId) {
      toast({
        variant: "destructive",
        title: "Invalid Sheet Link",
        description: "Failed to extract Spreadsheet ID from the account's sheet link.",
      });
      return;
    }

    setIsSyncingSheet(true);
    try {
      const url = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(mappingSheetTab)}`;
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`Failed to load sheet. Ensure tab name is exactly "${mappingSheetTab}" and sheet is shared.`);
      }
      
      const csvText = await res.text();
      const rows = parseCSV(csvText);

      if (rows.length < 2) {
        throw new Error("The sheet is empty or has insufficient rows.");
      }

      // Detect headers
      const headers = rows[0].map(h => h.toLowerCase());
      
      let itemIdx = headers.findIndex(h => h.includes('item') || h.includes('tasmac'));
      let mlIdx = headers.findIndex(h => h.includes('ml') || h.includes('size') || h.includes('pack'));
      let skuIdx = headers.findIndex(h => h.includes('store') || h.includes('sku') || h.includes('account'));

      // If headers not matched, use default layout B (Item - index 1), C (ML - index 2), E (Store SKU - index 4) or similar
      if (itemIdx === -1) itemIdx = 1; // Default to Column B
      if (mlIdx === -1) mlIdx = 2;   // Default to Column C
      if (skuIdx === -1) {
        // If not found, look for last non-empty column in first row or default to Column E (index 4)
        skuIdx = headers.length > 4 ? 4 : headers.length - 1;
      }

      const newMappings = { ...skuMappings };
      let importedCount = 0;

      for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        const rawItem = row[itemIdx]?.trim();
        const rawMl = row[mlIdx]?.trim();
        const rawSku = row[skuIdx]?.trim();

        if (rawItem && rawMl && rawSku) {
          const key = getMappingKey(rawItem, rawMl);
          newMappings[key] = rawSku;
          importedCount++;
        }
      }

      setSkuMappings(newMappings);
      if (typeof window !== 'undefined') {
        const key = `tasmac_sku_mappings_${shopName || 'default'}`;
        localStorage.setItem(key, JSON.stringify(newMappings));
      }

      toast({
        title: "Sync Successful",
        description: `Successfully loaded ${importedCount} mappings from Google Sheet tab "${mappingSheetTab}".`,
      });
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Sync Failed",
        description: error.message || "An error occurred while syncing from the sheet.",
      });
    } finally {
      setIsSyncingSheet(false);
    }
  };

  const handleImportPastedMapping = () => {
    if (!pastedMappingData.trim()) {
      toast({
        variant: "destructive",
        title: "Import Failed",
        description: "Please paste your tab-separated mapping data first.",
      });
      return;
    }

    try {
      const lines = pastedMappingData.trim().split('\n');
      const newMappings = { ...skuMappings };
      let importedCount = 0;

      for (const line of lines) {
        if (!line.trim()) continue;
        let parts = line.split('\t').map(p => p.trim());
        
        // Fallback: if no tabs are found but there are spaces, try to split by multiple spaces
        if (parts.length === 1 && line.includes('  ')) {
          parts = line.split(/ {2,}/).map(p => p.trim());
        }
        
        const nonEmpties = parts.filter(p => p !== '');
        
        // Skip header lines
        if (line.toLowerCase().includes('brand name') || line.toLowerCase().includes('store sku') || line.toLowerCase().includes('item\tml')) {
          continue;
        }

        if (nonEmpties.length >= 3) {
          const tasmacName = nonEmpties[0];
          const ml = nonEmpties[1];
          const storeSku = nonEmpties[nonEmpties.length - 1];

          if (tasmacName && ml && storeSku) {
            const key = getMappingKey(tasmacName, ml);
            newMappings[key] = storeSku;
            importedCount++;
          }
        }
      }

      setSkuMappings(newMappings);
      if (typeof window !== 'undefined') {
        const key = `tasmac_sku_mappings_${shopName || 'default'}`;
        localStorage.setItem(key, JSON.stringify(newMappings));
      }

      setPastedMappingData('');
      toast({
        title: "Import Successful",
        description: `Successfully imported ${importedCount} SKU mappings.`,
      });
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Import Failed",
        description: error.message || "An error occurred while importing pasted data.",
      });
    }
  };

  const triggerJsonDownload = (data: unknown, fileName: string) => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportAllShopMappings = () => {
    if (typeof window === 'undefined') return;
    const shops: Record<string, Record<string, string>> = {};
    let totalMappings = 0;

    for (let i = 0; i < localStorage.length; i++) {
      const storageKey = localStorage.key(i);
      if (!storageKey || !storageKey.startsWith('tasmac_sku_mappings_')) continue;
      try {
        const raw = localStorage.getItem(storageKey);
        const parsed = raw ? JSON.parse(raw) : null;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const validEntries: Record<string, string> = {};
          for (const [k, v] of Object.entries(parsed)) {
            if (typeof v === 'string') {
              validEntries[k] = v;
              totalMappings++;
            }
          }
          if (Object.keys(validEntries).length > 0) {
            shops[storageKey] = validEntries;
          }
        }
      } catch {
        // skip corrupted entry
      }
    }

    const shopCount = Object.keys(shops).length;
    if (shopCount === 0 || totalMappings === 0) {
      toast({
        variant: "destructive",
        title: "Nothing to Export",
        description: "No saved SKU mappings found in this browser.",
      });
      return;
    }

    const payload = {
      type: 'all_shops_sku_mappings',
      exportedAt: new Date().toISOString(),
      shops,
    };
    const fileName = `sku-mappings-all-shops-${format(new Date(), 'yyyy-MM-dd')}.json`;
    triggerJsonDownload(payload, fileName);

    toast({
      title: "Export Successful",
      description: `Exported ${totalMappings} mapping(s) across ${shopCount} shop(s) to ${fileName}.`,
    });
  };

  const handleExportCurrentShopMappings = () => {
    const count = Object.keys(skuMappings).length;
    if (count === 0) {
      toast({
        variant: "destructive",
        title: "Nothing to Export",
        description: "No saved SKU mappings found for the current shop.",
      });
      return;
    }

    const payload = {
      type: 'single_shop_sku_mappings',
      shopName: shopName || 'default',
      exportedAt: new Date().toISOString(),
      mappings: skuMappings,
    };
    const safeShop = (shopName || 'shop').replace(/[^a-zA-Z0-9_-]+/g, '_');
    const fileName = `sku-mappings-${safeShop}-${format(new Date(), 'yyyy-MM-dd')}.json`;
    triggerJsonDownload(payload, fileName);

    toast({
      title: "Export Successful",
      description: `Exported ${count} mapping(s) for ${shopName || 'current shop'} to ${fileName}.`,
    });
  };

  const handleImportMappingsJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0 || typeof window === 'undefined') return;

    const mergeIntoStorageKey = (storageKey: string, incoming: Record<string, unknown>): number => {
      let existing: Record<string, string> = {};
      try {
        const raw = localStorage.getItem(storageKey);
        const parsed = raw ? JSON.parse(raw) : null;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          existing = parsed as Record<string, string>;
        }
      } catch {
        existing = {};
      }

      const validIncoming: Record<string, string> = {};
      for (const [k, v] of Object.entries(incoming)) {
        if (typeof v === 'string') {
          validIncoming[k] = v;
        }
      }
      const incomingCount = Object.keys(validIncoming).length;
      if (incomingCount > 0) {
        const merged = { ...existing, ...validIncoming };
        localStorage.setItem(storageKey, JSON.stringify(merged));
      }
      return incomingCount;
    };

    const currentStorageKey = `tasmac_sku_mappings_${shopName || 'default'}`;
    const updatedShopKeys = new Set<string>();
    let totalImported = 0;
    let validFiles = 0;
    let failedFiles = 0;

    for (const file of files) {
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          failedFiles++;
          continue;
        }

        let fileImported = 0;
        if (
          parsed.type === 'all_shops_sku_mappings' &&
          parsed.shops &&
          typeof parsed.shops === 'object' &&
          !Array.isArray(parsed.shops)
        ) {
          for (const [storageKey, incomingMap] of Object.entries(parsed.shops)) {
            if (
              storageKey.startsWith('tasmac_sku_mappings_') &&
              incomingMap &&
              typeof incomingMap === 'object' &&
              !Array.isArray(incomingMap)
            ) {
              const count = mergeIntoStorageKey(storageKey, incomingMap as Record<string, unknown>);
              if (count > 0) {
                updatedShopKeys.add(storageKey);
                fileImported += count;
              }
            }
          }
        } else if (
          parsed.type === 'single_shop_sku_mappings' &&
          parsed.mappings &&
          typeof parsed.mappings === 'object' &&
          !Array.isArray(parsed.mappings)
        ) {
          const count = mergeIntoStorageKey(currentStorageKey, parsed.mappings as Record<string, unknown>);
          if (count > 0) {
            updatedShopKeys.add(currentStorageKey);
            fileImported += count;
          }
        } else {
          const count = mergeIntoStorageKey(currentStorageKey, parsed as Record<string, unknown>);
          if (count > 0) {
            updatedShopKeys.add(currentStorageKey);
            fileImported += count;
          }
        }

        if (fileImported > 0) {
          validFiles++;
          totalImported += fileImported;
        } else {
          failedFiles++;
        }
      } catch {
        failedFiles++;
      }
    }

    try {
      const refreshedRaw = localStorage.getItem(currentStorageKey);
      if (refreshedRaw) {
        const refreshedParsed = JSON.parse(refreshedRaw);
        if (refreshedParsed && typeof refreshedParsed === 'object' && !Array.isArray(refreshedParsed)) {
          setSkuMappings(refreshedParsed);
        }
      }
    } catch {
      // ignore refresh parse error
    }

    if (totalImported > 0) {
      toast({
        title: "Mappings Merged",
        description: `Merged ${totalImported} mapping(s) across ${updatedShopKeys.size} shop(s) from ${validFiles} file(s)${failedFiles > 0 ? ` (${failedFiles} skipped)` : ''}.`,
      });
    } else {
      toast({
        variant: "destructive",
        title: "Import Failed",
        description: "No valid SKU mappings found in the selected JSON file(s).",
      });
    }
  };

  const handleDeleteMapping = (mappingKey: string) => {
    const newMappings = { ...skuMappings };
    delete newMappings[mappingKey];
    setSkuMappings(newMappings);
    
    if (typeof window !== 'undefined') {
      const key = `tasmac_sku_mappings_${shopName || 'default'}`;
      localStorage.setItem(key, JSON.stringify(newMappings));
    }
    
    toast({
      title: "Mapping Deleted",
      description: "SKU mapping removed successfully.",
    });
  };

  return (
    <div className="flex flex-col min-h-screen bg-background">
      <Header />
      <main className="flex-1 container mx-auto p-4 md:p-8">
        <div className="grid gap-8">
          <Card>
            <CardHeader>
                <div className="flex justify-between items-center flex-wrap gap-4">
                    <div>
                        <CardTitle>Process Purchase Data</CardTitle>
                        <CardDescription>
                            மூன்றாம் தரப்பு போர்ட்டலில் இருந்து தரவை நகலெடுத்து கீழே உள்ள டெக்ஸ்ட் ஏரியாவில் ஒட்டவும். தரவு தானாகவே செயலாக்கப்படும்.
                        </CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                        {isShopThree(shopNumber, shopName) && (
                            <Button variant="outline" asChild className="font-semibold border-primary/40 text-primary hover:bg-primary/5">
                                <Link href="/tasmac-scanner">
                                    <Layers className="mr-2 h-4 w-4" />
                                    TASMAC Scanner
                                </Link>
                            </Button>
                        )}
                        <input
                            ref={invoiceFileInputRef}
                            type="file"
                            accept=".pdf,image/*"
                            className="hidden"
                            onChange={handleInvoiceFileUpload}
                        />
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => invoiceFileInputRef.current?.click()}
                            disabled={isOcrProcessing}
                            className="font-semibold"
                        >
                            {isOcrProcessing ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    {ocrStatus || 'Reading PDF...'}
                                </>
                            ) : (
                                <>
                                    <Upload className="mr-2 h-4 w-4" />
                                    Upload PDF / Image
                                </>
                            )}
                        </Button>
                        <Dialog open={isFetchDialogOpen} onOpenChange={(open) => {
                            setIsFetchDialogOpen(open);
                            if (!open) {
                                setOtpSent(false);
                                setTasmacOtp('');
                                setOtpCountdown(0);
                            }
                        }}>
                            <DialogTrigger asChild>
                                <Button variant="default" className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold">
                                    <KeyRound className="mr-2 h-4 w-4" />
                                    Fetch from TASMAC
                                </Button>
                            </DialogTrigger>
                            <DialogContent className="sm:max-w-[480px]">
                                <DialogHeader>
                                    <DialogTitle className="flex items-center gap-2 text-lg font-bold">
                                        <KeyRound className="h-5 w-5 text-primary" />
                                        Fetch Indent from TASMAC
                                    </DialogTitle>
                                    <DialogDescription className="text-xs text-muted-foreground">
                                        Authenticate using registered Mobile Number OTP or Session Cookie to fetch the latest stock transfer indent.
                                    </DialogDescription>
                                </DialogHeader>

                                {/* Tabs: Mobile OTP vs Session Cookie */}
                                <div className="flex border-b border-border/60 pb-1 mb-2">
                                    <button
                                        type="button"
                                        onClick={() => setFetchMode('otp')}
                                        className={cn(
                                            "px-3 py-1.5 text-xs font-semibold rounded-t-md transition-colors",
                                            fetchMode === 'otp'
                                                ? "border-b-2 border-primary text-primary"
                                                : "text-muted-foreground hover:text-foreground"
                                        )}
                                    >
                                        Mobile Number OTP
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setFetchMode('cookie')}
                                        className={cn(
                                            "px-3 py-1.5 text-xs font-semibold rounded-t-md transition-colors",
                                            fetchMode === 'cookie'
                                                ? "border-b-2 border-primary text-primary"
                                                : "text-muted-foreground hover:text-foreground"
                                        )}
                                    >
                                        Session Cookie
                                    </button>
                                </div>

                                {fetchMode === 'otp' ? (
                                    <form onSubmit={otpSent ? handleVerifyOtpAndFetch : (e) => { e.preventDefault(); handleSendOtp(); }} className="space-y-4 py-1">
                                        <div className="space-y-1.5">
                                            <div className="flex items-center justify-between">
                                                <Label htmlFor="tasmac-identifier" className="text-xs font-semibold">
                                                    TASMAC Mobile Number or Username
                                                </Label>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={handleSaveTasmacIdentifier}
                                                    disabled={isSavingCredentials || !tasmacIdentifier.trim()}
                                                    className="h-6 px-2 text-[11px] flex items-center gap-1 text-muted-foreground hover:text-primary"
                                                    title="Save identifier to browser and account"
                                                >
                                                    {isSavingCredentials ? (
                                                        <Loader2 className="h-3 w-3 animate-spin" />
                                                    ) : (
                                                        <Save className="h-3 w-3" />
                                                    )}
                                                    <span>Save</span>
                                                </Button>
                                            </div>
                                            <div className="flex gap-2">
                                                <Input
                                                    id="tasmac-identifier"
                                                    placeholder="e.g. 9840123456 or 22/2022-23"
                                                    value={tasmacIdentifier}
                                                    onChange={(e) => setTasmacIdentifier(e.target.value)}
                                                    disabled={isSendingOtp || isFetchingTasmac || otpSent}
                                                    className="text-sm font-medium"
                                                    required
                                                />
                                                {!otpSent ? (
                                                    <Button
                                                        type="button"
                                                        onClick={() => handleSendOtp()}
                                                        disabled={isSendingOtp || !tasmacIdentifier.trim()}
                                                        className="whitespace-nowrap font-medium"
                                                    >
                                                        {isSendingOtp ? (
                                                            <>
                                                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                                Sending...
                                                            </>
                                                        ) : (
                                                            'Send OTP'
                                                        )}
                                                    </Button>
                                                ) : (
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        onClick={() => {
                                                            setOtpSent(false);
                                                            setTasmacOtp('');
                                                            setOtpCountdown(0);
                                                        }}
                                                        disabled={isFetchingTasmac}
                                                        className="text-xs whitespace-nowrap"
                                                    >
                                                        Change
                                                    </Button>
                                                )}
                                            </div>
                                        </div>

                                        {otpSent && (
                                            <div className="space-y-3 p-3.5 bg-primary/5 rounded-lg border border-primary/20 animate-in fade-in slide-in-from-top-1 duration-200">
                                                <div className="flex items-center justify-between">
                                                    <Label htmlFor="tasmac-otp" className="text-xs font-bold text-primary flex items-center gap-1.5">
                                                        <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                                                        Enter 6-Digit OTP
                                                    </Label>
                                                    <Button
                                                        type="button"
                                                        variant="link"
                                                        size="sm"
                                                        onClick={() => handleSendOtp()}
                                                        disabled={isSendingOtp || isFetchingTasmac || otpCountdown > 0}
                                                        className="h-auto p-0 text-[11px] text-muted-foreground hover:text-primary"
                                                    >
                                                        {otpCountdown > 0 ? `Resend in ${otpCountdown}s` : 'Resend OTP'}
                                                    </Button>
                                                </div>
                                                <Input
                                                    id="tasmac-otp"
                                                    type="text"
                                                    inputMode="numeric"
                                                    pattern="[0-9]*"
                                                    maxLength={6}
                                                    placeholder="••••••"
                                                    value={tasmacOtp}
                                                    onChange={(e) => setTasmacOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                                    disabled={isFetchingTasmac}
                                                    className="text-center font-mono text-xl tracking-[0.4em] font-bold h-12"
                                                    autoFocus
                                                    required
                                                />
                                                <p className="text-[11px] text-muted-foreground">
                                                    OTP sent to your registered mobile phone.
                                                </p>
                                            </div>
                                        )}

                                        <div className="space-y-1.5">
                                            <Label htmlFor="tasmac-date" className="text-xs font-semibold">Purchase Date (Optional)</Label>
                                            <Input
                                                id="tasmac-date"
                                                type="date"
                                                value={tasmacDate}
                                                onChange={(e) => setTasmacDate(e.target.value)}
                                                disabled={isFetchingTasmac}
                                                className="text-xs"
                                            />
                                            <p className="text-[11px] text-muted-foreground">
                                                Leave empty to automatically fetch the latest indent.
                                            </p>
                                        </div>

                                        <div className="flex items-center space-x-2 pt-1">
                                            <Checkbox
                                                id="route-local"
                                                checked={routeThroughLocal}
                                                onCheckedChange={(checked) => {
                                                    const isChecked = checked === true;
                                                    setRouteThroughLocal(isChecked);
                                                    localStorage.setItem('tasmac_route_local', String(isChecked));
                                                }}
                                                disabled={isFetchingTasmac}
                                            />
                                            <Label htmlFor="route-local" className="cursor-pointer font-medium text-xs">
                                                Route through client machine (local dev server)
                                            </Label>
                                        </div>
                                        {routeThroughLocal && (
                                            <div className="space-y-1 pl-6">
                                                <Label htmlFor="local-port" className="text-[11px] text-muted-foreground">Local Dev Port</Label>
                                                <Input
                                                    id="local-port"
                                                    type="text"
                                                    placeholder="9002"
                                                    value={localPort}
                                                    onChange={(e) => setLocalPort(e.target.value)}
                                                    disabled={isFetchingTasmac}
                                                    className="w-20 h-7 text-xs"
                                                />
                                            </div>
                                        )}

                                        <DialogFooter className="pt-2">
                                            <Button
                                                type="button"
                                                variant="outline"
                                                onClick={() => setIsFetchDialogOpen(false)}
                                                disabled={isFetchingTasmac || isSendingOtp}
                                            >
                                                Cancel
                                            </Button>
                                            {otpSent ? (
                                                <Button
                                                    type="submit"
                                                    disabled={isFetchingTasmac || !tasmacOtp || tasmacOtp.length < 4}
                                                    className="font-semibold"
                                                >
                                                    {isFetchingTasmac ? (
                                                        <>
                                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                            Verifying & Fetching...
                                                        </>
                                                    ) : (
                                                        'Verify & Fetch Indent'
                                                    )}
                                                </Button>
                                            ) : (
                                                <Button
                                                    type="button"
                                                    onClick={() => handleSendOtp()}
                                                    disabled={isSendingOtp || !tasmacIdentifier.trim()}
                                                    className="font-semibold"
                                                >
                                                    {isSendingOtp ? (
                                                        <>
                                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                            Sending OTP...
                                                        </>
                                                    ) : (
                                                        'Send OTP'
                                                    )}
                                                </Button>
                                            )}
                                        </DialogFooter>
                                    </form>
                                ) : (
                                    <div className="space-y-4 py-1">
                                        <div className="space-y-1.5">
                                            <div className="flex items-center justify-between">
                                                <Label htmlFor="tasmac-cookie" className="text-xs font-semibold">
                                                    TASMAC Cookie / Session Token
                                                </Label>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => {
                                                        if (tasmacCookie.trim()) {
                                                            localStorage.setItem('tasmac_cookie', tasmacCookie.trim());
                                                            toast({ title: 'Cookie Saved', description: 'Saved in browser storage.' });
                                                        }
                                                    }}
                                                    disabled={!tasmacCookie.trim()}
                                                    className="h-6 px-2 text-[11px] text-muted-foreground hover:text-primary"
                                                >
                                                    <Save className="h-3 w-3 mr-1" />
                                                    Save
                                                </Button>
                                            </div>
                                            <textarea
                                                id="tasmac-cookie"
                                                rows={3}
                                                placeholder="Paste your TASMAC Cookie header here (e.g. ASP.NET_SessionId=...)"
                                                value={tasmacCookie}
                                                onChange={(e) => setTasmacCookie(e.target.value)}
                                                disabled={isFetchingTasmac}
                                                className="w-full text-xs font-mono p-2 rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                                            />
                                            <p className="text-[11px] text-muted-foreground">
                                                Copied from TASMAC browser DevTools Network tab.
                                            </p>
                                        </div>

                                        <div className="space-y-1.5">
                                            <Label htmlFor="tasmac-date-cookie" className="text-xs font-semibold">Purchase Date (Optional)</Label>
                                            <Input
                                                id="tasmac-date-cookie"
                                                type="date"
                                                value={tasmacDate}
                                                onChange={(e) => setTasmacDate(e.target.value)}
                                                disabled={isFetchingTasmac}
                                                className="text-xs"
                                            />
                                            <p className="text-[11px] text-muted-foreground">
                                                Leave empty to automatically fetch the latest indent.
                                            </p>
                                        </div>

                                        <div className="flex items-center space-x-2 pt-1">
                                            <Checkbox
                                                id="route-local-cookie"
                                                checked={routeThroughLocal}
                                                onCheckedChange={(checked) => {
                                                    const isChecked = checked === true;
                                                    setRouteThroughLocal(isChecked);
                                                    localStorage.setItem('tasmac_route_local', String(isChecked));
                                                }}
                                                disabled={isFetchingTasmac}
                                            />
                                            <Label htmlFor="route-local-cookie" className="cursor-pointer font-medium text-xs">
                                                Route through client machine (local dev server)
                                            </Label>
                                        </div>

                                        <DialogFooter className="pt-2">
                                            <Button
                                                type="button"
                                                variant="outline"
                                                onClick={() => setIsFetchDialogOpen(false)}
                                                disabled={isFetchingTasmac}
                                            >
                                                Cancel
                                            </Button>
                                            <Button
                                                type="button"
                                                onClick={handleFetchByCookie}
                                                disabled={isFetchingTasmac || !tasmacCookie.trim()}
                                                className="font-semibold"
                                            >
                                                {isFetchingTasmac ? (
                                                    <>
                                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                        Fetching...
                                                    </>
                                                ) : (
                                                    'Fetch Indent'
                                                )}
                                            </Button>
                                        </DialogFooter>
                                    </div>
                                )}
                            </DialogContent>
                        </Dialog>

                        <Dialog open={isMappingDialogOpen} onOpenChange={setIsMappingDialogOpen}>
                            <DialogTrigger asChild>
                                <Button variant="outline" className="font-semibold">
                                    <Database className="mr-2 h-4 w-4" />
                                    SKU Mapping
                                </Button>
                            </DialogTrigger>
                            <DialogContent className="sm:max-w-[650px] max-h-[85vh] overflow-y-auto">
                                <DialogHeader>
                                    <DialogTitle>Manage SKU Mappings</DialogTitle>
                                    <DialogDescription>
                                        TASMAC பெயர் மற்றும் அளவை உங்கள் கணக்கின் தனிப்பயன் SKU-வுடன் பொருத்தவும்.
                                    </DialogDescription>
                                </DialogHeader>
                                
                                <div className="space-y-6 py-4">

                                    {/* Export / Upload Mappings (Transfer Across Laptops) */}
                                    <div className="space-y-2 border-b pb-4">
                                        <h3 className="font-semibold text-sm">Export / Upload Mappings (Transfer Across Laptops)</h3>
                                        <p className="text-xs text-muted-foreground">
                                            Export all shops (or current shop) as JSON from each laptop, then upload one or multiple JSON files on the new laptop to merge them without overwriting existing mappings.
                                        </p>
                                        <input
                                            ref={mappingFileInputRef}
                                            type="file"
                                            accept=".json,application/json"
                                            multiple
                                            className="hidden"
                                            onChange={handleImportMappingsJson}
                                        />
                                        <div className="flex flex-wrap gap-2 pt-1">
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={handleExportAllShopMappings}
                                            >
                                                <Download className="mr-1.5 h-3.5 w-3.5" />
                                                Export All Shops
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={handleExportCurrentShopMappings}
                                                disabled={Object.keys(skuMappings).length === 0}
                                            >
                                                <Download className="mr-1.5 h-3.5 w-3.5" />
                                                Export Current Shop
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="default"
                                                size="sm"
                                                onClick={() => mappingFileInputRef.current?.click()}
                                            >
                                                <Upload className="mr-1.5 h-3.5 w-3.5" />
                                                Upload & Merge JSON
                                            </Button>
                                        </div>
                                    </div>

                                    {/* Paste Bulk Mapping */}
                                    <div className="space-y-2 border-b pb-4">
                                        <h3 className="font-semibold text-sm">Paste Mappings Manually</h3>
                                        <p className="text-xs text-muted-foreground">
                                            Google Sheet-ல் உள்ள Item, ML மற்றும் Store SKU காலம்களை நகலெடுத்து கீழே ஒட்டவும்.
                                        </p>
                                        <Textarea
                                            placeholder="Example:&#10;DIAMOND XXX RUM&#9;375ml&#9;DIAMOND XXX RUM&#10;OAK VAT MATURED RUM&#9;180ml&#9;oak vat"
                                            value={pastedMappingData}
                                            onChange={(e) => setPastedMappingData(e.target.value)}
                                            rows={4}
                                            className="font-mono text-xs mt-2"
                                        />
                                        <Button 
                                            type="button" 
                                            onClick={handleImportPastedMapping}
                                            size="sm"
                                            className="mt-2"
                                            disabled={!pastedMappingData.trim()}
                                        >
                                            Import Pasted Data
                                        </Button>
                                    </div>

                                    {/* Saved Mappings List */}
                                    <div className="space-y-2">
                                        <h3 className="font-semibold text-sm">Saved SKU Mappings ({Object.keys(skuMappings).length})</h3>
                                        {Object.keys(skuMappings).length === 0 ? (
                                            <p className="text-xs text-muted-foreground italic bg-accent/20 p-4 rounded text-center">
                                                No saved SKU mappings found for this account. Create some by importing or correcting mismatch items in the purchase table.
                                            </p>
                                        ) : (
                                            <ScrollArea className="h-48 border rounded-md">
                                                <Table>
                                                    <TableHeader>
                                                        <TableRow>
                                                            <TableHead className="text-xs">TASMAC Brand (ML)</TableHead>
                                                            <TableHead className="text-xs">Store SKU</TableHead>
                                                            <TableHead className="w-[80px]"></TableHead>
                                                        </TableRow>
                                                    </TableHeader>
                                                    <TableBody>
                                                        {Object.entries(skuMappings).map(([key, value]) => {
                                                            const [brand, ml] = key.split('--');
                                                            return (
                                                                <TableRow key={key}>
                                                                    <TableCell className="text-xs font-mono py-2">
                                                                        {brand} ({ml})
                                                                    </TableCell>
                                                                    <TableCell className="text-xs font-medium py-2">
                                                                        {value}
                                                                    </TableCell>
                                                                    <TableCell className="py-2">
                                                                        <Button
                                                                            variant="ghost"
                                                                            size="icon"
                                                                            onClick={() => handleDeleteMapping(key)}
                                                                            className="h-7 w-7 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                                                        >
                                                                            <Trash2 className="h-4 w-4" />
                                                                        </Button>
                                                                    </TableCell>
                                                                </TableRow>
                                                            );
                                                        })}
                                                    </TableBody>
                                                </Table>
                                            </ScrollArea>
                                        )}
                                    </div>
                                </div>
                                <DialogFooter>
                                    <Button type="button" onClick={() => setIsMappingDialogOpen(false)}>
                                        Close
                                    </Button>
                                </DialogFooter>
                            </DialogContent>
                        </Dialog>

                        <Dialog open={!!mergeDialogData} onOpenChange={(open) => { if (!open) setMergeDialogData(null); }}>
                            <DialogContent className="sm:max-w-[550px] max-h-[85vh] overflow-y-auto">
                                <DialogHeader>
                                    <DialogTitle className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
                                        <GitMerge className="h-5 w-5" />
                                        Duplicate Items Detected
                                    </DialogTitle>
                                    <DialogDescription>
                                        Mapping resulted in duplicate entries for <span className="font-semibold text-foreground font-mono">{mergeDialogData?.sku}</span>{mergeDialogData?.mergedPreview.packSize ? ` (${mergeDialogData.mergedPreview.packSize})` : ''}. You can merge these rows to sum the cases.
                                    </DialogDescription>
                                </DialogHeader>

                                {mergeDialogData && (
                                    <div className="space-y-4 py-2">
                                        <div className="space-y-2">
                                            <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                                                Duplicate Rows to Merge ({mergeDialogData.indices.length} rows)
                                            </div>
                                            <div className="border rounded-lg divide-y text-xs bg-muted/20 overflow-hidden">
                                                {mergeDialogData.items.map((it, idx) => (
                                                    <div key={idx} className="p-3 flex items-center justify-between gap-4">
                                                        <div className="space-y-0.5">
                                                            <div className="font-medium text-foreground">
                                                                Row {mergeDialogData.indices[idx] + 1} {it.srNo ? `(Sr. No ${it.srNo})` : ''}
                                                            </div>
                                                            <div className="text-muted-foreground font-mono text-[11px]">
                                                                {it.tasmacBrandName || it.brandName} • {it.packSize} • {new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(it.itemPrice || it.matchedProduct?.purchasePrice || 0)}
                                                            </div>
                                                        </div>
                                                        <div className="text-right shrink-0">
                                                            <div className="font-semibold text-foreground">
                                                                {it.qty} Cases <span className="text-muted-foreground font-normal">({it.calculatedQty} bottles)</span>
                                                            </div>
                                                            <div className="text-muted-foreground font-medium">
                                                                {it.totalValue}
                                                            </div>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>

                                        {/* Merged Preview Box */}
                                        <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700/60 rounded-lg">
                                            <div className="flex items-center justify-between gap-4 text-emerald-950 dark:text-emerald-100">
                                                <div className="space-y-0.5">
                                                    <div className="text-[11px] uppercase tracking-wider font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                                                        <Check className="h-3.5 w-3.5" />
                                                        Merged Result (Sum of Cases)
                                                    </div>
                                                    <div className="font-semibold text-sm font-mono text-emerald-900 dark:text-emerald-200">
                                                        {mergeDialogData.mergedPreview.brandName}
                                                    </div>
                                                    <div className="text-xs text-emerald-700 dark:text-emerald-300">
                                                        Pack Size: {mergeDialogData.mergedPreview.packSize}
                                                    </div>
                                                </div>
                                                <div className="text-right shrink-0">
                                                    <div className="text-lg font-bold text-emerald-700 dark:text-emerald-300">
                                                        {mergeDialogData.mergedPreview.qty} Cases
                                                    </div>
                                                    <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                                                        {mergeDialogData.mergedPreview.calculatedQty} Bottles
                                                    </div>
                                                    <div className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                                                        Total: {mergeDialogData.mergedPreview.totalValue}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                <DialogFooter className="gap-2 sm:gap-0">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() => setMergeDialogData(null)}
                                    >
                                        Keep Separate
                                    </Button>
                                    <Button
                                        type="button"
                                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium flex items-center gap-1.5 shadow-sm"
                                        onClick={handleConfirmMergeFromDialog}
                                    >
                                        <GitMerge className="h-4 w-4" />
                                        Merge Items ({mergeDialogData?.mergedPreview.qty} Cases)
                                    </Button>
                                </DialogFooter>
                            </DialogContent>
                        </Dialog>

                        <Dialog open={isUpdatePricesDialogOpen} onOpenChange={(open) => { if (!isUpdatingAllPrices) setIsUpdatePricesDialogOpen(open); }}>
                            <DialogContent className="sm:max-w-[620px] max-h-[85vh] flex flex-col p-0 overflow-hidden">
                                <DialogHeader className="p-6 pb-2">
                                    <DialogTitle className="flex items-center gap-2 text-indigo-700 dark:text-indigo-400 text-lg">
                                        <RefreshCw className={cn("h-5 w-5", isUpdatingAllPrices && "animate-spin")} />
                                        Update All Item Purchase Prices
                                    </DialogTitle>
                                    <DialogDescription className="text-xs text-muted-foreground">
                                        Sync Product Master purchase prices with the calculated rates from this purchase invoice.
                                    </DialogDescription>
                                </DialogHeader>

                                <div className="flex-1 overflow-y-auto px-6 py-2 space-y-4">
                                    {allUpdatableItems.length === 0 ? (
                                        <div className="text-center py-8 text-muted-foreground text-sm">
                                            No items with matched SKU and calculated price were found. Please map or match SKUs first.
                                        </div>
                                    ) : (
                                        <>
                                            {/* Summary stats */}
                                            <div className="grid grid-cols-2 gap-3">
                                                <div className="p-3 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 rounded-lg">
                                                    <div className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 uppercase tracking-wider">
                                                        Rate Differences
                                                    </div>
                                                    <div className="text-xl font-bold text-indigo-950 dark:text-indigo-100 mt-0.5">
                                                        {itemsWithPriceDiff.length} SKU{itemsWithPriceDiff.length === 1 ? '' : 's'}
                                                    </div>
                                                </div>
                                                <div className="p-3 bg-muted/40 border rounded-lg">
                                                    <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
                                                        Total Matched Items
                                                    </div>
                                                    <div className="text-xl font-bold text-foreground mt-0.5">
                                                        {allUpdatableItems.length} SKU{allUpdatableItems.length === 1 ? '' : 's'}
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Filter scope toggle if some items have no difference */}
                                            {itemsWithPriceDiff.length > 0 && itemsWithPriceDiff.length < allUpdatableItems.length && (
                                                <div className="flex items-center justify-between p-2.5 bg-muted/30 border rounded-lg text-xs">
                                                    <div className="space-y-0.5">
                                                        <div className="font-semibold text-foreground">Update Scope</div>
                                                        <div className="text-muted-foreground text-[11px]">
                                                            {updateOnlyChangedPrices 
                                                              ? `Updating ${itemsWithPriceDiff.length} items that have rate differences`
                                                              : `Updating all ${allUpdatableItems.length} matched items`}
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <label htmlFor="update-changed-only" className="text-xs font-medium cursor-pointer">
                                                            Only changed ({itemsWithPriceDiff.length})
                                                        </label>
                                                        <Checkbox
                                                            id="update-changed-only"
                                                            checked={updateOnlyChangedPrices}
                                                            onCheckedChange={(checked) => setUpdateOnlyChangedPrices(!!checked)}
                                                            disabled={isUpdatingAllPrices}
                                                        />
                                                    </div>
                                                </div>
                                            )}

                                            {/* Progress indicator during update */}
                                            {isUpdatingAllPrices && (
                                                <div className="p-3 bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-300 dark:border-indigo-800 rounded-lg space-y-2">
                                                    <div className="flex justify-between items-center text-xs font-medium text-indigo-900 dark:text-indigo-200">
                                                        <span className="flex items-center gap-1.5">
                                                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                            Updating prices in Product Master...
                                                        </span>
                                                        <span className="font-mono">
                                                            {updateAllProgress.current} / {updateAllProgress.total}
                                                        </span>
                                                    </div>
                                                    <Progress value={updateAllProgress.total > 0 ? (updateAllProgress.current / updateAllProgress.total) * 100 : 0} className="h-2" />
                                                </div>
                                            )}

                                            {/* Items List */}
                                            <div className="space-y-1.5">
                                                <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex justify-between">
                                                    <span>Items to Update ({itemsToDisplayForUpdate.length})</span>
                                                    <span>Rate Comparison</span>
                                                </div>
                                                <ScrollArea className="h-64 border rounded-lg divide-y bg-muted/10">
                                                    {itemsToDisplayForUpdate.length === 0 ? (
                                                        <div className="p-6 text-center text-xs text-muted-foreground">
                                                            All items already match Product Master prices.
                                                        </div>
                                                    ) : (
                                                        <div className="divide-y">
                                                            {itemsToDisplayForUpdate.map((item) => (
                                                                <div key={item.sku} className="p-2.5 px-3 flex items-center justify-between gap-3 text-xs hover:bg-muted/30 transition-colors">
                                                                    <div className="min-w-0 flex-1">
                                                                        <div className="font-semibold text-foreground truncate" title={item.brandName}>
                                                                            {item.brandName}
                                                                        </div>
                                                                        <div className="text-[11px] font-mono text-muted-foreground flex items-center gap-1.5">
                                                                            <span>{item.sku}</span>
                                                                            {item.packSize && <span>• {item.packSize}</span>}
                                                                        </div>
                                                                    </div>
                                                                    <div className="text-right shrink-0 space-y-0.5">
                                                                        <div className="flex items-center justify-end gap-1.5 font-mono">
                                                                            <span className="text-muted-foreground line-through text-[11px]">
                                                                                {item.oldPrice !== null ? `₹${item.oldPrice.toFixed(2)}` : 'Not set'}
                                                                            </span>
                                                                            <span className="text-muted-foreground">→</span>
                                                                            <span className="font-bold text-foreground">
                                                                                ₹{item.newPrice.toFixed(2)}
                                                                            </span>
                                                                        </div>
                                                                        <div>
                                                                            {item.hasDiff ? (
                                                                                <Badge
                                                                                    variant="outline"
                                                                                    className={cn(
                                                                                        "text-[10px] px-1 py-0 font-medium font-mono",
                                                                                        item.diff > 0
                                                                                            ? "border-amber-500 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40"
                                                                                            : "border-blue-500 text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40"
                                                                                    )}
                                                                                >
                                                                                    {item.diff > 0
                                                                                        ? `+₹${item.diff.toFixed(2)} (+${item.percentDiff.toFixed(1)}%)`
                                                                                        : `-₹${Math.abs(item.diff).toFixed(2)} (${item.percentDiff.toFixed(1)}%)`}
                                                                                </Badge>
                                                                            ) : (
                                                                                <span className="text-[10px] text-muted-foreground font-mono">Match</span>
                                                                            )}
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                </ScrollArea>
                                            </div>
                                        </>
                                    )}
                                </div>

                                <DialogFooter className="p-4 px-6 border-t bg-muted/20 gap-2 sm:gap-0">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() => setIsUpdatePricesDialogOpen(false)}
                                        disabled={isUpdatingAllPrices}
                                    >
                                        Cancel
                                    </Button>
                                    <Button
                                        type="button"
                                        className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium flex items-center gap-1.5 shadow-sm"
                                        onClick={() => handleExecuteUpdateAllPrices(itemsToDisplayForUpdate)}
                                        disabled={isUpdatingAllPrices || itemsToDisplayForUpdate.length === 0}
                                    >
                                        {isUpdatingAllPrices ? (
                                            <>
                                                <Loader2 className="h-4 w-4 animate-spin" />
                                                Updating ({updateAllProgress.current}/{updateAllProgress.total})...
                                            </>
                                        ) : (
                                            <>
                                                <RefreshCw className="h-4 w-4" />
                                                Confirm & Update ({itemsToDisplayForUpdate.length})
                                            </>
                                        )}
                                    </Button>
                                </DialogFooter>
                            </DialogContent>
                        </Dialog>

                        <Dialog open={createProductRowIndex !== null} onOpenChange={(open) => { if (!open && !isCreatingProduct) setCreateProductRowIndex(null); }}>
                            <DialogContent className="sm:max-w-[480px]">
                                <DialogHeader>
                                    <DialogTitle className="flex items-center gap-2">
                                        <Plus className="h-5 w-5 text-primary" />
                                        Create New Product
                                    </DialogTitle>
                                    <DialogDescription>
                                        Add this unmatched item to Product Master and link it to the current row.
                                    </DialogDescription>
                                </DialogHeader>
                                <form onSubmit={handleCreateProductSubmit} className="space-y-4 py-1">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="new-prod-sku">SKU</Label>
                                        <Input
                                            id="new-prod-sku"
                                            value={newProductForm.SKU}
                                            onChange={(e) => setNewProductForm(prev => ({ ...prev, SKU: e.target.value }))}
                                            placeholder="e.g. Brand Name-180ML"
                                            required
                                            disabled={isCreatingProduct}
                                        />
                                    </div>
                                    <div className="grid grid-cols-3 gap-3">
                                        <div className="space-y-1.5">
                                            <Label htmlFor="new-prod-category">Category</Label>
                                            <Input
                                                id="new-prod-category"
                                                list="category-options"
                                                value={newProductForm.category}
                                                onChange={(e) => setNewProductForm(prev => ({ ...prev, category: e.target.value }))}
                                                placeholder="Liquor"
                                                required
                                                disabled={isCreatingProduct}
                                            />
                                            <datalist id="category-options">
                                                <option value="Liquor" />
                                                <option value="Beer" />
                                                <option value="Wine" />
                                            </datalist>
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label htmlFor="new-prod-brand">Brand</Label>
                                            <Input
                                                id="new-prod-brand"
                                                list="brand-options"
                                                value={newProductForm.brand}
                                                onChange={(e) => setNewProductForm(prev => ({ ...prev, brand: e.target.value }))}
                                                placeholder="RUM"
                                                required
                                                disabled={isCreatingProduct}
                                            />
                                            <datalist id="brand-options">
                                                <option value="BRANDY" />
                                                <option value="WHISKY" />
                                                <option value="RUM" />
                                                <option value="VODKA" />
                                                <option value="GIN" />
                                                <option value="BEER" />
                                                <option value="WINE" />
                                            </datalist>
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label htmlFor="new-prod-size">Size</Label>
                                            <Input
                                                id="new-prod-size"
                                                value={newProductForm.size}
                                                onChange={(e) => setNewProductForm(prev => ({ ...prev, size: e.target.value }))}
                                                placeholder="180ML"
                                                required
                                                disabled={isCreatingProduct}
                                            />
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="space-y-1.5">
                                            <Label htmlFor="new-prod-purchase">Purchase Price</Label>
                                            <Input
                                                id="new-prod-purchase"
                                                type="number"
                                                step="any"
                                                value={newProductForm.purchasePrice}
                                                onChange={(e) => {
                                                    const val = e.target.value;
                                                    setNewProductForm(prev => {
                                                        const p = parseFloat(val);
                                                        const s = parseFloat(prev.salePrice);
                                                        const profit = !isNaN(p) && !isNaN(s) ? (s - p).toFixed(2) : prev.profitAmount;
                                                        return { ...prev, purchasePrice: val, profitAmount: profit };
                                                    });
                                                }}
                                                placeholder="100"
                                                required
                                                disabled={isCreatingProduct}
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label htmlFor="new-prod-sale">Sale Price</Label>
                                            <Input
                                                id="new-prod-sale"
                                                type="number"
                                                step="any"
                                                value={newProductForm.salePrice}
                                                onChange={(e) => {
                                                    const val = e.target.value;
                                                    setNewProductForm(prev => {
                                                        const s = parseFloat(val);
                                                        const p = parseFloat(prev.purchasePrice);
                                                        const profit = !isNaN(s) && !isNaN(p) ? (s - p).toFixed(2) : prev.profitAmount;
                                                        return { ...prev, salePrice: val, profitAmount: profit };
                                                    });
                                                }}
                                                placeholder="120"
                                                required
                                                disabled={isCreatingProduct}
                                            />
                                            {salePriceSuggestion && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const suggested = String(salePriceSuggestion.suggestedPrice);
                                                        const p = parseFloat(newProductForm.purchasePrice);
                                                        const profit = !isNaN(p)
                                                            ? (salePriceSuggestion.suggestedPrice - p).toFixed(2)
                                                            : newProductForm.profitAmount;
                                                        setNewProductForm(prev => ({
                                                            ...prev,
                                                            salePrice: suggested,
                                                            profitAmount: profit,
                                                        }));
                                                    }}
                                                    className="text-[11px] text-left text-primary hover:underline font-medium flex items-center gap-1"
                                                    title="Click to apply suggested sale price"
                                                >
                                                    Suggested: ₹{salePriceSuggestion.suggestedPrice} (from {salePriceSuggestion.sourceSku} @ ₹{salePriceSuggestion.sourceSalePrice})
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="space-y-1.5">
                                            <Label htmlFor="new-prod-profit">Profit Amount</Label>
                                            <Input
                                                id="new-prod-profit"
                                                type="number"
                                                step="any"
                                                value={newProductForm.profitAmount}
                                                onChange={(e) => setNewProductForm(prev => ({ ...prev, profitAmount: e.target.value }))}
                                                placeholder="20"
                                                required
                                                disabled={isCreatingProduct}
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label htmlFor="new-prod-stock">Stock</Label>
                                            <Input
                                                id="new-prod-stock"
                                                type="number"
                                                value={newProductForm.stock}
                                                onChange={(e) => setNewProductForm(prev => ({ ...prev, stock: e.target.value }))}
                                                placeholder="0"
                                                disabled={isCreatingProduct}
                                            />
                                        </div>
                                    </div>
                                    <DialogFooter>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            onClick={() => setCreateProductRowIndex(null)}
                                            disabled={isCreatingProduct}
                                        >
                                            Cancel
                                        </Button>
                                        <Button type="submit" disabled={isCreatingProduct}>
                                            {isCreatingProduct ? (
                                                <>
                                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                    Creating...
                                                </>
                                            ) : (
                                                'Create Product'
                                            )}
                                        </Button>
                                    </DialogFooter>
                                </form>
                            </DialogContent>
                        </Dialog>

                        {sheetLink && (
                            <Button
                                variant="outline"
                                onClick={() => window.open(sheetLink, '_blank')}
                            >
                                <Sheet className="mr-2 h-4 w-4" />
                                Open Sheet
                            </Button>
                        )}
                    </div>
                </div>
            </CardHeader>
            <CardContent className="space-y-4">
                 <div className="mb-4 max-w-xs">
                    <div className="space-y-2">
                        <Label htmlFor="bill-date">Bill Date</Label>
                        <Popover open={isDatePickerOpen} onOpenChange={setIsDatePickerOpen}>
                        <PopoverTrigger asChild>
                            <Button
                            id="bill-date"
                            variant={"outline"}
                            className={cn(
                                "w-full justify-start text-left font-normal",
                                !billDate && "text-muted-foreground"
                            )}
                             disabled={isSubmitting}
                            >
                            <CalendarIcon className="mr-2 h-4 w-4" />
                            {billDate ? format(billDate, "PPP") : <span>Pick a date</span>}
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                            <Calendar
                            mode="single"
                            selected={billDate}
                            onSelect={(date) => {
                                setBillDate(date);
                                setIsDatePickerOpen(false);
                            }}
                            initialFocus
                            />
                        </PopoverContent>
                        </Popover>
                    </div>
                </div>
                 <Textarea
                    placeholder="Paste your copied data here..."
                    value={pastedData}
                    onChange={(e) => setPastedData(e.target.value)}
                    rows={10}
                    className="font-mono text-sm"
                    disabled={isSubmitting}
                />
            </CardContent>
          </Card>

          {parsedItems.length > 0 && (() => {
            const priceChangedCount = parsedItems.filter(item => {
              const masterPrice = item.matchedProduct?.purchasePrice;
              return item.matchStatus === 'found' && typeof item.itemPrice === 'number' && item.itemPrice > 0 && typeof masterPrice === 'number' && masterPrice > 0 && Math.abs(item.itemPrice - masterPrice) >= 0.01;
            }).length;

            return (
            <Card>
                <CardHeader>
                    <div className="flex justify-between items-center flex-wrap gap-2">
                        <div>
                            <CardTitle>Purchase Order Preview</CardTitle>
                            <CardDescription>
                                Review the parsed items below before submitting.
                            </CardDescription>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          {duplicateGroups.length > 0 && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="border-amber-500 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/40 px-2.5 py-1 text-xs flex items-center gap-1.5 font-semibold"
                              onClick={handleMergeAllDuplicates}
                            >
                              <GitMerge className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                              <span>Merge All Duplicates ({duplicateGroups.length})</span>
                            </Button>
                          )}
                          {allUpdatableItems.length > 0 && (
                            <Button
                              size="sm"
                              className={cn(
                                "px-2.5 py-1 text-xs flex items-center gap-1.5 font-semibold shadow-sm transition-colors",
                                itemsWithPriceDiff.length > 0
                                  ? "bg-indigo-600 hover:bg-indigo-700 text-white"
                                  : "bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/60"
                              )}
                              onClick={() => setIsUpdatePricesDialogOpen(true)}
                              disabled={isUpdatingAllPrices}
                              title="Update purchase prices in Product Master"
                            >
                              {isUpdatingAllPrices ? (
                                <>
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  <span>Updating ({updateAllProgress.current}/{updateAllProgress.total})...</span>
                                </>
                              ) : (
                                <>
                                  <RefreshCw className="h-3.5 w-3.5" />
                                  <span>Update All Item Prices {itemsWithPriceDiff.length > 0 ? `(${itemsWithPriceDiff.length})` : ''}</span>
                                </>
                              )}
                            </Button>
                          )}
                          {priceChangedCount > 0 && (
                            <Badge variant="outline" className="border-amber-500 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 text-xs flex items-center gap-1.5 font-medium">
                                <AlertCircle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                                <span>{priceChangedCount} item{priceChangedCount > 1 ? 's have' : ' has'} rate difference vs Product Master</span>
                            </Badge>
                          )}
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="space-y-4">
                    {duplicateGroups.length > 0 && (
                      <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3 text-amber-900 dark:text-amber-200">
                        <div className="flex items-center gap-2.5">
                          <AlertCircle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0" />
                          <div>
                            <p className="text-sm font-semibold">
                              Duplicate items found in purchase table ({duplicateGroups.length} SKU{duplicateGroups.length > 1 ? 's' : ''})
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {duplicateGroups.map(g => `${g.sku}${g.packSize ? ` (${g.packSize})` : ''} (${g.indices.length} rows)`).join(', ')}
                            </p>
                          </div>
                        </div>
                        <Button
                          size="sm"
                          className="bg-amber-600 hover:bg-amber-700 text-white font-medium text-xs flex items-center gap-1.5 shadow-sm"
                          onClick={handleMergeAllDuplicates}
                        >
                          <GitMerge className="h-3.5 w-3.5" />
                          Merge All Duplicates
                        </Button>
                      </div>
                    )}
                    {itemsWithPriceDiff.length > 0 && (
                      <div className="bg-indigo-500/10 border border-indigo-500/30 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3 text-indigo-950 dark:text-indigo-200">
                        <div className="flex items-center gap-2.5">
                          <RefreshCw className="h-5 w-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                          <div>
                            <p className="text-sm font-semibold">
                              Rate differences detected ({itemsWithPriceDiff.length} SKU{itemsWithPriceDiff.length > 1 ? 's' : ''})
                            </p>
                            <p className="text-xs text-muted-foreground">
                              Purchase prices in this bill differ from Product Master. You can update all item prices at once.
                            </p>
                          </div>
                        </div>
                        <Button
                          size="sm"
                          className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-xs flex items-center gap-1.5 shadow-sm"
                          onClick={() => setIsUpdatePricesDialogOpen(true)}
                          disabled={isUpdatingAllPrices}
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Review & Update All ({itemsWithPriceDiff.length})
                        </Button>
                      </div>
                    )}
                    <ScrollArea className="h-96">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Sr.No</TableHead>
                                    <TableHead>Brand Name</TableHead>
                                    <TableHead>Pack Size</TableHead>
                                    <TableHead className="text-right">Case</TableHead>
                                    <TableHead className="text-right">QTY</TableHead>
                                    <TableHead className="text-right">Tax %</TableHead>
                                    <TableHead className="text-right">Item Price</TableHead>
                                    <TableHead className="text-right">Total Value</TableHead>
                                    <TableHead>Status</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {parsedItems.map((item, index) => {
                                  const itemDuplicateGroup = duplicateGroupByRowIndex.get(index);
                                  const isDuplicate = !!itemDuplicateGroup;
                                  const itemPrice = item.itemPrice;
                                  const masterPrice = item.matchedProduct?.purchasePrice;
                                  const hasItemPrice = typeof itemPrice === 'number' && itemPrice > 0;
                                  const hasMasterPrice = typeof masterPrice === 'number' && masterPrice > 0;
                                  const priceDiff = (typeof itemPrice === 'number' && typeof masterPrice === 'number') ? (itemPrice - masterPrice) : 0;
                                  const hasSignificantDiff = (typeof itemPrice === 'number' && typeof masterPrice === 'number') && Math.abs(priceDiff) >= 0.01;
                                  const percentDiff = (hasSignificantDiff && typeof masterPrice === 'number' && masterPrice > 0) ? ((priceDiff / masterPrice) * 100) : 0;
                                  const isZeroAV = (parseFloat(String(item.addedValue || '').replace(/,/g, '')) || 0) === 0;

                                  return (
                                  <TableRow key={index} className={cn(hasSignificantDiff && "bg-amber-50/20 dark:bg-amber-950/10", isDuplicate && "bg-amber-100/30 dark:bg-amber-900/10 border-l-2 border-l-amber-500")}>
                                      <TableCell>{item.srNo}</TableCell>
                                      <TableCell>
                                          <Popover open={openPopoverIndex === index} onOpenChange={(open) => setOpenPopoverIndex(open ? index : null)}>
                                              <PopoverTrigger asChild>
                                                  <Button
                                                      variant="ghost"
                                                      role="combobox"
                                                      disabled={isSubmitting}
                                                      className={cn(
                                                          "h-auto p-1 font-normal justify-start text-left hover:bg-accent hover:text-accent-foreground w-full max-w-[300px]",
                                                          item.matchStatus === 'not found' && "border border-destructive/50 text-destructive hover:bg-destructive/10 hover:text-destructive px-2 py-1"
                                                      )}
                                                  >
                                                      <span className="truncate mr-2">{item.brandName || "Select SKU"}</span>
                                                      <ChevronsUpDown className="ml-auto h-4 w-4 shrink-0 opacity-50" />
                                                  </Button>
                                              </PopoverTrigger>
                                              <PopoverContent className="w-[350px] p-0" align="start">
                                                  <Command>
                                                      <CommandInput placeholder="Search SKU..." />
                                                      <CommandList>
                                                          <CommandEmpty>No SKU found.</CommandEmpty>
                                                          <CommandGroup className="max-h-[300px] overflow-y-auto">
                                                              {productMaster?.productList?.map((product, pIdx) => (
                                                                  <CommandItem
                                                                      key={`${product.SKU}-${pIdx}`}
                                                                      value={product.SKU}
                                                                      onSelect={() => {
                                                                          handleSelectProduct(index, product);
                                                                      }}
                                                                  >
                                                                      <Check
                                                                          className={cn(
                                                                              "mr-2 h-4 w-4",
                                                                              item.apiSku === product.SKU ? "opacity-100" : "opacity-0"
                                                                          )}
                                                                      />
                                                                      {product.SKU}
                                                                  </CommandItem>
                                                              ))}
                                                          </CommandGroup>
                                                      </CommandList>
                                                  </Command>
                                              </PopoverContent>
                                          </Popover>
                                      </TableCell>
                                      <TableCell>{item.packSize}</TableCell>
                                      <TableCell className="text-right">{item.qty}</TableCell>
                                      <TableCell className="text-right">
                                        <Input
                                            type="number"
                                            value={item.calculatedQty}
                                            onChange={(e) => handleBottleQtyChange(index, e.target.value)}
                                            onWheel={(e) => e.currentTarget.blur()}
                                            className="text-right h-8 w-24 ml-auto"
                                            disabled={isSubmitting}
                                        />
                                      </TableCell>
                                      <TableCell className="text-right">
                                        {isZeroAV ? (
                                          <div className="flex items-center justify-end gap-1.5">
                                            <div className="flex items-center gap-0.5">
                                              <Input
                                                type="number"
                                                step="0.1"
                                                value={item.customTaxPercent !== undefined ? item.customTaxPercent : 58}
                                                onChange={(e) => handleTaxPercentChange(index, e.target.value)}
                                                onWheel={(e) => e.currentTarget.blur()}
                                                className="text-right h-8 w-14 px-1.5 py-0.5 text-xs font-semibold bg-amber-50/60 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 focus-visible:ring-amber-500"
                                                title="Edit Tax % for 0.00 Added Value item"
                                                disabled={isSubmitting}
                                              />
                                              <span className="text-xs font-medium text-amber-700 dark:text-amber-400">%</span>
                                            </div>
                                            <div className="flex items-center gap-0.5">
                                              <Input
                                                type="number"
                                                min="1"
                                                value={item.customPackQty === 0 ? '' : (item.customPackQty ?? getPackSizeNumber(item.packSize))}
                                                onChange={(e) => handlePackQtyChange(index, e.target.value)}
                                                onWheel={(e) => e.currentTarget.blur()}
                                                className="text-right h-8 w-12 px-1.5 py-0.5 text-xs font-semibold bg-amber-50/60 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 focus-visible:ring-amber-500"
                                                title="Edit Bottles per Case for 0.00 Added Value item"
                                                disabled={isSubmitting}
                                              />
                                              <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">/cs</span>
                                            </div>
                                          </div>
                                        ) : (
                                          <span className="text-xs text-muted-foreground font-medium">
                                            {item.taxRate ? `${(item.taxRate * 100).toFixed(0)}%` : '220%'}
                                          </span>
                                        )}
                                      </TableCell>
                                      <TableCell className="text-right font-medium">
                                        {item.itemPrice ? (
                                          <Popover
                                            open={openRatePopoverIndex === index}
                                            onOpenChange={(open) => setOpenRatePopoverIndex(open ? index : null)}
                                          >
                                            <PopoverTrigger asChild>
                                              <button
                                                type="button"
                                                className="cursor-pointer inline-flex flex-col items-end text-right hover:opacity-80 transition-opacity focus:outline-none focus:ring-1 focus:ring-ring rounded px-1.5 py-0.5"
                                                title="Click to view rate breakdown & update price"
                                              >
                                                <span className={cn(hasSignificantDiff && (priceDiff > 0 ? "text-amber-700 dark:text-amber-300 font-semibold" : "text-blue-700 dark:text-blue-300 font-semibold"))}>
                                                  {new Intl.NumberFormat('en-IN', {
                                                    style: 'currency',
                                                    currency: 'INR',
                                                    minimumFractionDigits: 2,
                                                    maximumFractionDigits: 4,
                                                  }).format(item.itemPrice)}
                                                </span>
                                                {hasSignificantDiff ? (
                                                  priceDiff > 0 ? (
                                                    <span className="text-[10px] flex items-center gap-0.5 text-amber-600 dark:text-amber-400 font-medium">
                                                      <ArrowUpRight className="h-3 w-3 inline" />
                                                      +₹{priceDiff.toFixed(2)} ({percentDiff > 0 ? `+${percentDiff.toFixed(1)}%` : ''})
                                                    </span>
                                                  ) : (
                                                    <span className="text-[10px] flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400 font-medium">
                                                      <ArrowDownRight className="h-3 w-3 inline" />
                                                      -₹{Math.abs(priceDiff).toFixed(2)} ({percentDiff.toFixed(1)}%)
                                                    </span>
                                                  )
                                                ) : null}
                                              </button>
                                            </PopoverTrigger>
                                            <PopoverContent side="left" className="text-xs space-y-2.5 p-3 w-72 bg-popover text-popover-foreground border shadow-xl">
                                              <div className="flex items-center justify-between border-b pb-1.5">
                                                <div className="font-semibold text-sm">Rate Breakdown</div>
                                                {item.apiSku && (
                                                  <Badge variant="outline" className="text-[10px] font-mono max-w-[130px] truncate px-1.5 py-0">
                                                    {item.apiSku}
                                                  </Badge>
                                                )}
                                              </div>
                                              <div className="space-y-1.5">
                                                <div className="flex justify-between gap-4">
                                                  <span className="text-muted-foreground">TASMAC New Rate:</span>
                                                  <span className="font-mono font-semibold text-foreground">
                                                    ₹{item.itemPrice.toFixed(4)}
                                                  </span>
                                                </div>
                                                <div className="flex justify-between gap-4">
                                                  <span className="text-muted-foreground">Tax Applied:</span>
                                                  <span className="font-mono font-medium">
                                                    {isZeroAV
                                                      ? `${item.customTaxPercent ?? 58}% (on Rate, ${(item.customPackQty && item.customPackQty > 0) ? item.customPackQty : getPackSizeNumber(item.packSize)}/cs)`
                                                      : `${item.taxRate ? (item.taxRate * 100).toFixed(0) : '220'}% (on AV)`}
                                                  </span>
                                                </div>
                                                <div className="flex justify-between gap-4">
                                                  <span className="text-muted-foreground">Additional Charge:</span>
                                                  <span className="font-mono font-medium">+₹10.20</span>
                                                </div>
                                                <div className="flex justify-between gap-4">
                                                  <span className="text-muted-foreground">Product Master Price:</span>
                                                  <span className="font-mono font-medium">
                                                    {hasMasterPrice ? `₹${masterPrice.toFixed(2)}` : 'Not Set'}
                                                  </span>
                                                </div>
                                                {hasSignificantDiff && (
                                                  <div className="flex justify-between gap-4 pt-1 border-t border-dashed">
                                                    <span className="text-muted-foreground">Difference:</span>
                                                    <span className={cn("font-mono font-semibold", priceDiff > 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400")}>
                                                      {priceDiff > 0 ? `+₹${priceDiff.toFixed(2)} (+${percentDiff.toFixed(2)}%)` : `-₹${Math.abs(priceDiff).toFixed(2)} (${percentDiff.toFixed(2)}%)`}
                                                    </span>
                                                  </div>
                                                )}
                                              </div>
                                              <div className="pt-2 border-t">
                                                <Button
                                                  size="sm"
                                                  className="w-full h-8 text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white flex items-center justify-center gap-1.5 shadow-sm"
                                                  disabled={updatingPriceIndex === index || !item.apiSku}
                                                  onClick={() => handleUpdatePurchasePrice(item, index)}
                                                >
                                                  {updatingPriceIndex === index ? (
                                                    <>
                                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                      Updating Price...
                                                    </>
                                                  ) : (
                                                    <>
                                                      <RefreshCw className="h-3.5 w-3.5" />
                                                      Update Price
                                                    </>
                                                  )}
                                                </Button>
                                                {!item.apiSku && (
                                                  <p className="text-[10px] text-destructive text-center mt-1">
                                                    Select/match SKU first to update price
                                                  </p>
                                                )}
                                              </div>
                                            </PopoverContent>
                                          </Popover>
                                        ) : (
                                          <span className="text-muted-foreground">-</span>
                                        )}
                                      </TableCell>
                                      <TableCell className="text-right">{item.totalValue}</TableCell>
                                      <TableCell>
                                          <div className="flex flex-col gap-1 items-start">
                                              <div className="flex items-center gap-1.5">
                                                <Badge variant={item.matchStatus === 'found' ? 'default' : 'destructive'} className={item.matchStatus === 'found' ? 'bg-green-600' : ''}>
                                                    {item.matchStatus === 'found' ? 'Found' : 'Not Found'}
                                                </Badge>
                                                {item.matchStatus === 'not found' && (
                                                  <Button
                                                    type="button"
                                                    size="icon"
                                                    variant="outline"
                                                    className="h-6 w-6 border-primary/40 text-primary hover:bg-primary/10"
                                                    onClick={() => handleOpenCreateProduct(index)}
                                                    title="Create new product in Product Master"
                                                  >
                                                    <Plus className="h-3.5 w-3.5" />
                                                  </Button>
                                                )}
                                              </div>
                                              {isDuplicate && (
                                                <Button
                                                  size="sm"
                                                  variant="ghost"
                                                  className="h-5 px-1.5 text-[10px] text-amber-700 dark:text-amber-300 bg-amber-100 hover:bg-amber-200 dark:bg-amber-950/60 dark:hover:bg-amber-900 border border-amber-400/50 flex items-center gap-1 font-semibold rounded"
                                                  onClick={() => handleOpenMergeForGroup(itemDuplicateGroup!)}
                                                  title="Click to merge duplicate rows for this item"
                                                >
                                                  <GitMerge className="h-3 w-3" />
                                                  Duplicate • Merge
                                                </Button>
                                              )}
                                              {hasSignificantDiff && (
                                                <Badge
                                                  variant="outline"
                                                  className={cn(
                                                    "text-[10px] px-1.5 py-0 font-medium whitespace-nowrap",
                                                    priceDiff > 0
                                                      ? "border-amber-500 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40"
                                                      : "border-blue-500 text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40"
                                                  )}
                                                >
                                                  {priceDiff > 0 ? `▲ Price Up` : `▼ Price Down`}
                                                </Badge>
                                              )}
                                          </div>
                                      </TableCell>
                                  </TableRow>
                                  );
                                })}
                            </TableBody>
                        </Table>
                    </ScrollArea>
                </CardContent>
                <CardFooter className="flex flex-col items-start gap-4 font-bold text-lg">
                    <div className="flex flex-wrap justify-between items-center w-full gap-4">
                        <div className="flex gap-8">
                            <div>
                                Total Cases: {totalQty.toFixed(2)}
                            </div>
                            <div>
                                Total Value: {new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(totalValue)}
                            </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-4">
                             <div className="space-y-2 text-base">
                                <Label htmlFor="bill-number">Bill Number</Label>
                                <Input
                                    id="bill-number"
                                    placeholder="Enter bill number"
                                    value={billNumber}
                                    onChange={(e) => setBillNumber(e.target.value)}
                                    disabled={isSubmitting}
                                    className="w-48"
                                />
                             </div>
                             <div className="space-y-2 text-base">
                                <Label htmlFor="actual-bill-value">Actual Bill Value</Label>
                                <Input
                                    id="actual-bill-value"
                                    type="number"
                                    placeholder="Enter actual value"
                                    value={actualBillValue}
                                    onChange={(e) => setActualBillValue(e.target.value)}
                                    onWheel={(e) => e.currentTarget.blur()}
                                    className="w-48"
                                />
                             </div>
                             <div className="text-base">
                                <div>Difference</div>
                                 <div className={cn("font-bold", difference > 0 ? 'text-green-600' : difference < 0 ? 'text-red-600' : '')}>
                                    {new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(difference)}
                                </div>
                             </div>
                        </div>
                    </div>
                    <div className="flex justify-end gap-4 w-full">
                         <Button onClick={handleSubmitPurchase} disabled={isSubmitting}>
                            {isSubmitting ? 'Submitting...' : 'Submit Purchase'}
                        </Button>
                    </div>
                </CardFooter>
            </Card>
            );
          })()}

        </div>
      </main>
    </div>
  );
}
