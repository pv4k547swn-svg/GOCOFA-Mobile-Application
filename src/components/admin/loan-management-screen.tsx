import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/app-text';
import * as ImagePicker from 'expo-image-picker';
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LoanSignaturePad } from '@/components/admin/loan-signature-pad';
import {
  approveLoanApplication,
  createLoanApplication,
  deleteLoanDraft,
  downloadLoanDocument,
  downloadLoanSchedule,
  getLoanApplication,
  getLoanApplications,
  getLoanFarmers,
  markLoanInstallmentPaid,
  rejectLoanApplication,
  submitLoanApplication,
  uploadLoanDocument,
} from '@/lib/loan-api';
import type {
  LoanApplication,
  LoanApplicationType,
  LoanDocument,
  LoanDocumentType,
  LoanFarmer,
  LoanIdType,
  LoanInstallment,
} from '@/lib/loan-api';

const colors = {
  blue: '#123C91',
  dark: '#17243A',
  muted: '#68758A',
  border: '#D9E1ED',
  background: '#F6F8FC',
  white: '#FFFFFF',
  green: '#087443',
  red: '#B42318',
  amber: '#8A4B08',
};

type LoanManagementScreenProps = {
  token: string;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
};

type SignatureTarget = {
  label: string;
  documentType: 'farmer_signature' | 'guarantor_signature';
  farmerId?: string;
};

function formatAmount(amount: number) {
  return `Le ${amount.toLocaleString('en-SL', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDate(value: string) {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  if (!year || !month || !day) return value;
  return new Date(year, month - 1, day).toLocaleDateString();
}

function statusLabel(status: LoanApplication['status']) {
  if (status === 'pending_approval') return 'Awaiting approval';
  if (status === 'approved') return 'Approved';
  if (status === 'completed') return 'Completed';
  if (status === 'rejected') return 'Rejected';
  return 'Draft';
}

function idTypeLabel(idType: LoanIdType) {
  return idType === 'national_id' ? 'National ID' : 'Voter ID';
}

function findDocument(
  documents: LoanDocument[],
  type: LoanDocumentType,
  farmerId?: string,
) {
  return documents.find(
    (document) =>
      document.documentType === type &&
      (type.startsWith('guarantor') ? document.farmerId === null : document.farmerId === farmerId),
  );
}

function ChoiceButton({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.choiceButton, selected && styles.selectedChoiceButton]}>
      <Text style={[styles.choiceText, selected && styles.selectedChoiceText]}>{label}</Text>
    </Pressable>
  );
}

async function saveDownloadedFile(
  bytes: Uint8Array,
  fileName: string,
  contentType: string,
) {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([new Uint8Array(bytes).buffer], { type: contentType }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }

  const safeFileName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const file = new File(Paths.cache, safeFileName);
  if (file.exists) file.delete();
  file.create();
  await file.write(bytes);
  if (contentType === 'application/pdf') {
    await Print.printAsync({ uri: file.uri });
    return;
  }
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('File sharing is not available on this device.');
  }
  await Sharing.shareAsync(file.uri, { mimeType: contentType });
}

export function LoanManagementScreen({
  token,
  canCreate,
  canUpdate,
  canDelete,
}: LoanManagementScreenProps) {
  const [applications, setApplications] = useState<LoanApplication[]>([]);
  const [farmers, setFarmers] = useState<LoanFarmer[]>([]);
  const [selectedFarmers, setSelectedFarmers] = useState<LoanFarmer[]>([]);
  const [farmerIdTypes, setFarmerIdTypes] = useState<Record<string, LoanIdType>>({});
  const [applicationType, setApplicationType] = useState<LoanApplicationType>('individual');
  const [requestedAmount, setRequestedAmount] = useState('');
  const [monthlyInterestRate, setMonthlyInterestRate] = useState('');
  const [durationMonths, setDurationMonths] = useState('');
  const [guarantorName, setGuarantorName] = useState('');
  const [guarantorIdType, setGuarantorIdType] = useState<LoanIdType>('national_id');
  const [farmerSearch, setFarmerSearch] = useState('');
  const [selectedApplication, setSelectedApplication] = useState<LoanApplication | null>(null);
  const [signatureTarget, setSignatureTarget] = useState<SignatureTarget | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [paymentReferences, setPaymentReferences] = useState<Record<string, string>>({});
  const [expandedFarmers, setExpandedFarmers] = useState<Record<string, boolean>>({});
  const [isCreateFormOpen, setIsCreateFormOpen] = useState(false);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [isDeleteConfirmationOpen, setIsDeleteConfirmationOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [activeAction, setActiveAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadApplications = useCallback(async (refresh = false) => {
    if (refresh) setIsRefreshing(true);
    setError(null);
    try {
      setApplications(await getLoanApplications(token));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load loan records.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [token]);

  useEffect(() => {
    void Promise.resolve().then(() => loadApplications());
  }, [loadApplications]);

  useEffect(() => {
    if (!canCreate) return;
    let active = true;
    const timeout = setTimeout(() => {
      getLoanFarmers(token, farmerSearch)
        .then((result) => {
          if (active) setFarmers(result);
        })
        .catch((loadError: unknown) => {
          if (active) {
            setError(
              loadError instanceof Error ? loadError.message : 'Unable to search for farmers.',
            );
          }
        });
    }, farmerSearch ? 250 : 0);
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [canCreate, farmerSearch, token]);

  const selectedIds = useMemo(
    () => new Set(selectedFarmers.map((farmer) => farmer.id)),
    [selectedFarmers],
  );

  const openApplication = async (applicationId: string) => {
    setActiveAction(`open:${applicationId}`);
    setError(null);
    try {
      setSelectedApplication(await getLoanApplication(token, applicationId));
      setIsDetailsOpen(true);
      setIsDeleteConfirmationOpen(false);
      setRejectReason('');
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to open this loan.');
    } finally {
      setActiveAction(null);
    }
  };

  const refreshSelectedApplication = async () => {
    if (!selectedApplication) return;
    const updated = await getLoanApplication(token, selectedApplication.id);
    setSelectedApplication(updated);
    setApplications((current) =>
      current.map((application) =>
        application.id === updated.id ? { ...application, ...updated } : application,
      ),
    );
  };

  const toggleFarmer = (farmer: LoanFarmer) => {
    setSelectedFarmers((current) => {
      if (current.some((item) => item.id === farmer.id)) {
        return current.filter((item) => item.id !== farmer.id);
      }
      if (applicationType === 'individual') return [farmer];
      if (current.length >= 20) {
        setError('A group loan can include up to 20 farmers.');
        return current;
      }
      return [...current, farmer];
    });
    setFarmerIdTypes((current) => ({
      ...current,
      [farmer.id]: current[farmer.id] ?? 'national_id',
    }));
    setError(null);
  };

  const changeApplicationType = (type: LoanApplicationType) => {
    setApplicationType(type);
    if (type === 'individual') {
      setSelectedFarmers((current) => current.slice(0, 1));
    }
  };

  const handleCreateDraft = async () => {
    setError(null);
    if (selectedFarmers.length === 0) {
      setError('Select a farmer before creating the application.');
      return;
    }
    if (applicationType === 'group' && selectedFarmers.length < 2) {
      setError('Select at least two farmers for a group application.');
      return;
    }
    if (
      !requestedAmount.trim() ||
      !monthlyInterestRate.trim() ||
      !durationMonths.trim() ||
      !guarantorName.trim()
    ) {
      setError('Complete the amount, monthly interest rate, duration, and guarantor details.');
      return;
    }
    setActiveAction('create');
    try {
      const application = await createLoanApplication(token, {
        applicationType,
        members: selectedFarmers.map((farmer) => ({
          farmerId: farmer.id,
          idType: farmerIdTypes[farmer.id] ?? 'national_id',
        })),
        requestedAmount,
        monthlyInterestRate,
        durationMonths: Number(durationMonths),
        guarantorName,
        guarantorIdType,
      });
      setRequestedAmount('');
      setMonthlyInterestRate('');
      setDurationMonths('');
      setGuarantorName('');
      setSelectedFarmers([]);
      setIsCreateFormOpen(false);
      await loadApplications(true);
      setSelectedApplication(await getLoanApplication(token, application.id));
      setIsDetailsOpen(true);
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Unable to create the loan.');
    } finally {
      setActiveAction(null);
    }
  };

  const chooseImage = async (
    documentType: LoanDocumentType,
    farmerId?: string,
    source: 'camera' | 'library' = 'library',
  ) => {
    if (!selectedApplication) return;
    const actionId = `upload:${documentType}:${farmerId ?? 'guarantor'}`;
    setActiveAction(actionId);
    setError(null);
    try {
      const permission = source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        throw new Error(
          permission.canAskAgain
            ? source === 'camera'
              ? 'Camera access is needed to photograph this document.'
              : 'Photo access is needed to choose this document.'
            : source === 'camera'
              ? 'Allow camera access in Settings to photograph this document.'
              : 'Allow photo access in Settings to choose this document.',
        );
      }
      const result = source === 'camera'
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.9 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset || (asset.mimeType && !asset.mimeType.startsWith('image/'))) {
        throw new Error('Choose a supported image file.');
      }
      const file = asset.file ?? new File(asset.uri);
      await uploadLoanDocument(
        token,
        selectedApplication.id,
        documentType,
        file,
        asset.fileName ?? `${documentType}-${Date.now()}.${asset.mimeType?.split('/')[1] ?? 'jpg'}`,
        farmerId,
      );
      await refreshSelectedApplication();
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Unable to upload the file.');
    } finally {
      setActiveAction(null);
    }
  };

  const uploadDigitalSignature = async (svg: string) => {
    if (!selectedApplication || !signatureTarget) return;
    const target = signatureTarget;
    const actionId = `upload:${target.documentType}:${target.farmerId ?? 'guarantor'}`;
    setActiveAction(actionId);
    setError(null);
    try {
      await uploadLoanDocument(
        token,
        selectedApplication.id,
        target.documentType,
        new Blob([svg], { type: 'image/svg+xml' }),
        `${target.documentType}.svg`,
        target.farmerId,
      );
      setSignatureTarget(null);
      await refreshSelectedApplication();
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Unable to save the signature.');
    } finally {
      setActiveAction(null);
    }
  };

  const handleSubmit = async () => {
    if (!selectedApplication) return;
    setActiveAction(`submit:${selectedApplication.id}`);
    setError(null);
    try {
      const updated = await submitLoanApplication(token, selectedApplication.id);
      setSelectedApplication(updated);
      await loadApplications(true);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Unable to submit the loan.');
    } finally {
      setActiveAction(null);
    }
  };

  const handleApproval = async (approve: boolean) => {
    if (!selectedApplication) return;
    if (!approve && !rejectReason.trim()) {
      setError('Enter a reason before rejecting this loan.');
      return;
    }
    const applicationId = selectedApplication.id;
    setActiveAction(`${approve ? 'approve' : 'reject'}:${applicationId}`);
    setError(null);
    try {
      const updated = approve
        ? await approveLoanApplication(token, applicationId)
        : await rejectLoanApplication(token, applicationId, rejectReason);
      setSelectedApplication(updated);
      setRejectReason('');
      await loadApplications(true);
    } catch (reviewError) {
      setError(reviewError instanceof Error ? reviewError.message : 'Unable to review this loan.');
    } finally {
      setActiveAction(null);
    }
  };

  const handlePayment = async (installment: LoanInstallment) => {
    if (!selectedApplication) return;
    const applicationId = selectedApplication.id;
    setActiveAction(`pay:${installment.id}`);
    setError(null);
    try {
      const updated = await markLoanInstallmentPaid(
        token,
        applicationId,
        installment.id,
        paymentReferences[installment.id] ?? '',
      );
      setSelectedApplication(updated);
      setPaymentReferences((current) => {
        const next = { ...current };
        delete next[installment.id];
        return next;
      });
      await loadApplications(true);
    } catch (paymentError) {
      setError(paymentError instanceof Error ? paymentError.message : 'Unable to record payment.');
    } finally {
      setActiveAction(null);
    }
  };

  const handleDeleteDraft = async () => {
    if (!selectedApplication) return;
    setActiveAction(`delete:${selectedApplication.id}`);
    setError(null);
    try {
      await deleteLoanDraft(token, selectedApplication.id);
      setIsDetailsOpen(false);
      setSelectedApplication(null);
      setIsDeleteConfirmationOpen(false);
      await loadApplications(true);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Unable to delete this draft.');
    } finally {
      setActiveAction(null);
    }
  };

  const saveLoanPdf = async () => {
    if (!selectedApplication) return;
    setActiveAction(`pdf:${selectedApplication.id}`);
    setError(null);
    try {
      const file = await downloadLoanSchedule(token, selectedApplication.id);
      await saveDownloadedFile(file.bytes, file.fileName, file.contentType);
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : 'Unable to download the schedule.');
    } finally {
      setActiveAction(null);
    }
  };

  const saveDocument = async (document: LoanDocument) => {
    setActiveAction(`download:${document.id}`);
    setError(null);
    try {
      const file = await downloadLoanDocument(token, document.id);
      await saveDownloadedFile(file.bytes, file.fileName, file.contentType);
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : 'Unable to download the file.');
    } finally {
      setActiveAction(null);
    }
  };

  const applicationsByStatus = useMemo(() => {
    const pending = applications.filter((application) => application.status === 'pending_approval').length;
    const active = applications.filter((application) => application.status === 'approved').length;
    return { pending, active };
  }, [applications]);

  const renderEvidence = (
    label: string,
    documentType: LoanDocumentType,
    farmerId?: string,
  ) => {
    if (!selectedApplication) return null;
    const document = findDocument(selectedApplication.documents, documentType, farmerId);
    const uploading = activeAction === `upload:${documentType}:${farmerId ?? 'guarantor'}`;
    const signatureType = documentType === 'farmer_signature' ||
      documentType === 'guarantor_signature'
      ? documentType
      : null;
    const canUpload = selectedApplication.status === 'draft' && (canCreate || canUpdate);
    return (
      <View style={styles.evidenceRow}>
        <View style={styles.evidenceInfo}>
          <Text style={styles.evidenceLabel}>{label}</Text>
          <Text style={[styles.evidenceStatus, document && styles.successText]}>
            {document ? `Uploaded · ${document.fileName}` : 'Required'}
          </Text>
        </View>
        {document ? (
          <Pressable
            accessibilityRole="button"
            disabled={activeAction !== null}
            onPress={() => void saveDocument(document)}
            style={styles.smallButton}>
            {activeAction === `download:${document.id}` ? (
              <ActivityIndicator color={colors.blue} size="small" />
            ) : (
              <Text style={styles.smallButtonText}>View</Text>
            )}
          </Pressable>
        ) : null}
        {canUpload && (
          <View style={styles.evidenceActions}>
            {uploading ? (
              <ActivityIndicator color={colors.blue} size="small" />
            ) : (
              <>
                <Pressable
                  accessibilityRole="button"
                  disabled={activeAction !== null}
                  onPress={() => void chooseImage(documentType, farmerId)}
                  style={styles.smallButton}>
                  <Text style={styles.smallButtonText}>Choose image</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={activeAction !== null}
                  onPress={() => void chooseImage(documentType, farmerId, 'camera')}
                  style={styles.smallButton}>
                  <Text style={styles.smallButtonText}>Camera</Text>
                </Pressable>
                {signatureType && (
                  <Pressable
                    accessibilityRole="button"
                    disabled={activeAction !== null}
                    onPress={() => setSignatureTarget({
                      label,
                      documentType: signatureType,
                      farmerId,
                    })}
                    style={styles.smallButton}>
                    <Text style={styles.smallButtonText}>Sign digitally</Text>
                  </Pressable>
                )}
              </>
            )}
          </View>
        )}
      </View>
    );
  };

  const renderScheduleForFarmer = (farmerId: string, farmerName: string) => {
    if (!selectedApplication) return null;
    const schedule = selectedApplication.schedule.filter((item) => item.farmerId === farmerId);
    if (schedule.length === 0) return null;
    const nextInstallment = schedule.find((item) => item.paidAt === null);
    const expanded = expandedFarmers[farmerId] ?? false;
    return (
      <View key={farmerId} style={styles.schedulePanel}>
        <View style={styles.scheduleHeading}>
          <View style={styles.scheduleName}>
            <Text style={styles.memberName}>{farmerName}</Text>
            <Text style={styles.mutedText}>
              Principal share {formatAmount(
                selectedApplication.members.find((member) => member.farmerId === farmerId)
                  ?.principalAmount ?? 0,
              )}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            onPress={() => setExpandedFarmers((current) => ({
              ...current,
              [farmerId]: !expanded,
            }))}>
            <Text style={styles.linkText}>{expanded ? 'Hide schedule' : `All ${schedule.length} months`}</Text>
          </Pressable>
        </View>
        {nextInstallment ? (
          <View style={styles.nextInstallment}>
            <Text style={styles.detailText}>
              Next: month {nextInstallment.installmentNumber} · due {formatDate(nextInstallment.dueDate)}
            </Text>
            <Text style={styles.paymentAmount}>{formatAmount(nextInstallment.totalDue)}</Text>
            {canUpdate && selectedApplication.status === 'approved' && (
              <View style={styles.paymentControls}>
                <TextInput
                  accessibilityLabel={`Payment reference for ${farmerName} month ${nextInstallment.installmentNumber}`}
                  onChangeText={(value) => setPaymentReferences((current) => ({
                    ...current,
                    [nextInstallment.id]: value,
                  }))}
                  placeholder="Optional payment reference"
                  placeholderTextColor={colors.muted}
                  style={styles.referenceInput}
                  value={paymentReferences[nextInstallment.id] ?? ''}
                />
                <Pressable
                  accessibilityRole="button"
                  disabled={activeAction !== null}
                  onPress={() => void handlePayment(nextInstallment)}
                  style={styles.primaryButton}>
                  {activeAction === `pay:${nextInstallment.id}` ? (
                    <ActivityIndicator color={colors.white} size="small" />
                  ) : (
                    <Text style={styles.primaryButtonText}>Mark paid</Text>
                  )}
                </Pressable>
              </View>
            )}
          </View>
        ) : (
          <Text style={styles.successText}>All monthly installments paid.</Text>
        )}
        {expanded && (
          <View style={styles.installmentList}>
            {schedule.map((installment) => (
              <View key={installment.id} style={styles.installmentRow}>
                <View style={styles.installmentDetails}>
                  <Text style={styles.detailText}>
                    Month {installment.installmentNumber} · {formatDate(installment.dueDate)}
                  </Text>
                  <Text style={styles.mutedText}>
                    Principal {formatAmount(installment.principalDue)} · Interest {formatAmount(installment.interestDue)}
                  </Text>
                </View>
                <View style={styles.installmentRight}>
                  <Text style={styles.installmentAmount}>{formatAmount(installment.totalDue)}</Text>
                  <Text style={[
                    styles.installmentStatus,
                    installment.paidAt ? styles.successText : styles.pendingText,
                  ]}>
                    {installment.paidAt ? `Paid ${formatDate(installment.paidAt)}` : 'Unpaid'}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        )}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.headingRow}>
        <View style={styles.headingCopy}>
          <Text style={styles.heading}>Farmer loans</Text>
          <Text style={styles.description}>
            Create individual or group applications, review documents, and track monthly repayments.
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Refresh loan applications"
          disabled={isRefreshing}
          onPress={() => void loadApplications(true)}
          style={styles.refreshButton}>
          <MaterialDesignIcons color={colors.blue} name="refresh" size={22} />
        </Pressable>
      </View>

      <View style={styles.summaryRow}>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryValue}>{applications.length}</Text>
          <Text style={styles.summaryLabel}>Applications</Text>
        </View>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryValue}>{applicationsByStatus.pending}</Text>
          <Text style={styles.summaryLabel}>Awaiting approval</Text>
        </View>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryValue}>{applicationsByStatus.active}</Text>
          <Text style={styles.summaryLabel}>Active loans</Text>
        </View>
      </View>

      {canCreate && (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: isCreateFormOpen }}
          onPress={() => setIsCreateFormOpen((open) => !open)}
          style={styles.createToggle}>
          <MaterialDesignIcons color={colors.white} name="plus" size={20} />
          <Text style={styles.createToggleText}>
            {isCreateFormOpen ? 'Close application form' : 'New loan application'}
          </Text>
        </Pressable>
      )}

      {isCreateFormOpen && canCreate && (
        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>Loan application</Text>
          <Text style={styles.fieldLabel}>Application type</Text>
          <View style={styles.choiceRow}>
            <ChoiceButton
              label="Individual"
              onPress={() => changeApplicationType('individual')}
              selected={applicationType === 'individual'}
            />
            <ChoiceButton
              label="Group"
              onPress={() => changeApplicationType('group')}
              selected={applicationType === 'group'}
            />
          </View>

          <Text style={styles.fieldLabel}>Select farmer{applicationType === 'group' ? 's' : ''}</Text>
          <TextInput
            accessibilityLabel="Search farmers"
            onChangeText={setFarmerSearch}
            placeholder="Search farmer name or phone"
            placeholderTextColor={colors.muted}
            style={styles.input}
            value={farmerSearch}
          />
          <View style={styles.farmerResults}>
            {farmers.slice(0, 8).map((farmer) => {
              const selected = selectedIds.has(farmer.id);
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  key={farmer.id}
                  onPress={() => toggleFarmer(farmer)}
                  style={[styles.farmerResult, selected && styles.selectedFarmerResult]}>
                  <View style={styles.farmerResultCopy}>
                    <Text style={styles.farmerName}>{farmer.fullName}</Text>
                    <Text style={styles.mutedText}>{farmer.phoneNumber}</Text>
                  </View>
                  <MaterialDesignIcons
                    color={selected ? colors.green : colors.muted}
                    name={selected ? 'check-circle' : 'plus-circle-outline'}
                    size={21}
                  />
                </Pressable>
              );
            })}
            {farmers.length === 0 && (
              <Text style={styles.mutedText}>No farmers found. Try a different search.</Text>
            )}
          </View>
          {selectedFarmers.map((farmer) => (
            <View key={farmer.id} style={styles.selectedFarmerCard}>
              <Text style={styles.farmerName}>{farmer.fullName}</Text>
              <View style={styles.choiceRow}>
                <ChoiceButton
                  label="National ID"
                  onPress={() => setFarmerIdTypes((current) => ({
                    ...current,
                    [farmer.id]: 'national_id',
                  }))}
                  selected={(farmerIdTypes[farmer.id] ?? 'national_id') === 'national_id'}
                />
                <ChoiceButton
                  label="Voter ID"
                  onPress={() => setFarmerIdTypes((current) => ({
                    ...current,
                    [farmer.id]: 'voter_id',
                  }))}
                  selected={farmerIdTypes[farmer.id] === 'voter_id'}
                />
              </View>
            </View>
          ))}
          <View style={styles.inputGrid}>
            <View style={styles.inputColumn}>
              <Text style={styles.fieldLabel}>Total loan amount (Le)</Text>
              <TextInput
                accessibilityLabel="Total loan amount"
                keyboardType="decimal-pad"
                onChangeText={setRequestedAmount}
                placeholder="e.g. 5000.00"
                placeholderTextColor={colors.muted}
                style={styles.input}
                value={requestedAmount}
              />
            </View>
            <View style={styles.inputColumn}>
              <Text style={styles.fieldLabel}>Monthly interest rate (%)</Text>
              <TextInput
                accessibilityLabel="Monthly interest rate"
                keyboardType="decimal-pad"
                onChangeText={setMonthlyInterestRate}
                placeholder="e.g. 2.5"
                placeholderTextColor={colors.muted}
                style={styles.input}
                value={monthlyInterestRate}
              />
            </View>
            <View style={styles.inputColumn}>
              <Text style={styles.fieldLabel}>Duration (months)</Text>
              <TextInput
                accessibilityLabel="Loan duration in months"
                keyboardType="number-pad"
                onChangeText={setDurationMonths}
                placeholder="e.g. 12"
                placeholderTextColor={colors.muted}
                style={styles.input}
                value={durationMonths}
              />
            </View>
          </View>
          <Text style={styles.calculationNote}>
            Repayments use reducing-balance interest with equal monthly installments.
            Group principal is split equally between selected farmers.
          </Text>
          <Text style={styles.sectionTitle}>Guarantor</Text>
          <TextInput
            accessibilityLabel="Guarantor full name"
            onChangeText={setGuarantorName}
            placeholder="Full name of guarantor"
            placeholderTextColor={colors.muted}
            style={styles.input}
            value={guarantorName}
          />
          <View style={styles.choiceRow}>
            <ChoiceButton
              label="National ID"
              onPress={() => setGuarantorIdType('national_id')}
              selected={guarantorIdType === 'national_id'}
            />
            <ChoiceButton
              label="Voter ID"
              onPress={() => setGuarantorIdType('voter_id')}
              selected={guarantorIdType === 'voter_id'}
            />
          </View>
          {error && (
            <View accessibilityLiveRegion="polite" style={styles.errorPanel}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}
          <Pressable
            accessibilityRole="button"
            disabled={activeAction !== null}
            onPress={() => void handleCreateDraft()}
            style={[styles.primaryButton, activeAction !== null && styles.disabledButton]}>
            {activeAction === 'create' ? (
              <ActivityIndicator color={colors.white} size="small" />
            ) : (
              <Text style={styles.primaryButtonText}>Create draft and add documents</Text>
            )}
          </Pressable>
        </View>
      )}

      {error && !isCreateFormOpen && (
        <View accessibilityLiveRegion="polite" style={styles.errorPanel}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      {isLoading ? (
        <View style={styles.statePanel}>
          <ActivityIndicator color={colors.blue} size="large" />
          <Text style={styles.stateText}>Loading loan applications…</Text>
        </View>
      ) : (
        <View style={styles.applicationList}>
          {applications.length === 0 ? (
            <View style={styles.statePanel}>
              <MaterialDesignIcons color={colors.muted} name="bank-outline" size={30} />
              <Text style={styles.emptyTitle}>No loan applications yet</Text>
              <Text style={styles.stateText}>
                New farmer loan applications will appear here.
              </Text>
            </View>
          ) : (
            applications.map((application) => (
              <Pressable
                accessibilityRole="button"
                disabled={activeAction !== null}
                key={application.id}
                onPress={() => void openApplication(application.id)}
                style={styles.applicationCard}>
                <View style={styles.cardTopRow}>
                  <View style={styles.cardHeading}>
                    <Text style={styles.applicationTitle}>
                      {application.applicationType === 'group' ? 'Group loan' : 'Individual loan'}
                    </Text>
                    <Text style={[
                      styles.statusBadge,
                      application.status === 'approved' && styles.approvedBadge,
                      application.status === 'completed' && styles.completedBadge,
                      application.status === 'rejected' && styles.rejectedBadge,
                      application.status === 'pending_approval' && styles.pendingBadge,
                    ]}>
                      {statusLabel(application.status)}
                    </Text>
                  </View>
                  <Text style={styles.applicationAmount}>{formatAmount(application.requestedAmount)}</Text>
                </View>
                <Text numberOfLines={2} style={styles.memberNames}>
                  {application.memberNames.join(', ') || `${application.memberCount} farmer(s)`}
                </Text>
                <Text style={styles.detailText}>
                  {application.memberCount} farmer{application.memberCount === 1 ? '' : 's'} ·{' '}
                  {application.durationMonths} months · {application.monthlyInterestRate}% monthly
                </Text>
                {application.status === 'approved' && (
                  <Text style={styles.detailText}>
                    {application.unpaidInstallments} installment{application.unpaidInstallments === 1 ? '' : 's'} unpaid
                  </Text>
                )}
              </Pressable>
            ))
          )}
        </View>
      )}

      <Modal
        animationType="slide"
        onRequestClose={() => {
          setIsDetailsOpen(false);
          setError(null);
        }}
        presentationStyle="fullScreen"
        visible={isDetailsOpen && selectedApplication !== null}>
        <SafeAreaView style={styles.modalRoot}>
          <View style={styles.modalHeader}>
            <View style={styles.modalHeaderCopy}>
              <Text style={styles.modalTitle}>
                {selectedApplication?.applicationType === 'group' ? 'Group loan' : 'Loan application'}
              </Text>
              {selectedApplication && (
                <Text style={styles.modalSubtitle}>{statusLabel(selectedApplication.status)}</Text>
              )}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close loan details"
              onPress={() => {
                setIsDetailsOpen(false);
                setError(null);
              }}
              style={styles.closeButton}>
              <MaterialDesignIcons color={colors.dark} name="close" size={24} />
            </Pressable>
          </View>
          {selectedApplication && (
            <ScrollView contentContainerStyle={styles.modalContent}>
              {error && (
                <View accessibilityLiveRegion="polite" style={styles.errorPanel}>
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              )}
              <View style={styles.detailCard}>
                <Text style={styles.detailAmount}>{formatAmount(selectedApplication.requestedAmount)}</Text>
                <Text style={styles.detailText}>
                  {selectedApplication.monthlyInterestRate}% monthly reducing-balance interest ·{' '}
                  {selectedApplication.durationMonths} installments
                </Text>
                <Text style={styles.detailText}>
                  Created {new Date(selectedApplication.createdAt).toLocaleDateString()}
                </Text>
                {selectedApplication.rejectionReason && (
                  <Text style={styles.rejectionReason}>
                    Rejection reason: {selectedApplication.rejectionReason}
                  </Text>
                )}
              </View>

              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>Borrowers and required documents</Text>
                {selectedApplication.members.map((member) => (
                  <View key={member.farmerId} style={styles.memberEvidence}>
                    <Text style={styles.memberName}>{member.fullName}</Text>
                    <Text style={styles.mutedText}>
                      {member.phoneNumber} · {idTypeLabel(member.idType)}
                    </Text>
                    {renderEvidence(`${idTypeLabel(member.idType)} · ${member.fullName}`, 'farmer_id', member.farmerId)}
                    {renderEvidence(`Signature · ${member.fullName}`, 'farmer_signature', member.farmerId)}
                  </View>
                ))}
                <View style={styles.memberEvidence}>
                  <Text style={styles.memberName}>Guarantor: {selectedApplication.guarantorName}</Text>
                  <Text style={styles.mutedText}>{idTypeLabel(selectedApplication.guarantorIdType)}</Text>
                  {renderEvidence(`${idTypeLabel(selectedApplication.guarantorIdType)} · guarantor`, 'guarantor_id')}
                  {renderEvidence('Guarantor signature', 'guarantor_signature')}
                </View>
              </View>

              {selectedApplication.status === 'draft' && canCreate && (
                <View style={styles.actionPanel}>
                  <Text style={styles.calculationNote}>
                    All borrower and guarantor IDs and signatures are required before submission.
                    Uploaded files are stored privately and only visible to staff with loan access.
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    disabled={activeAction !== null}
                    onPress={() => void handleSubmit()}
                    style={[styles.primaryButton, activeAction !== null && styles.disabledButton]}>
                    {activeAction === `submit:${selectedApplication.id}` ? (
                      <ActivityIndicator color={colors.white} size="small" />
                    ) : (
                      <Text style={styles.primaryButtonText}>Submit for approval</Text>
                    )}
                  </Pressable>
                </View>
              )}

              {selectedApplication.status === 'draft' && canDelete && (
                <View style={styles.actionPanel}>
                  {isDeleteConfirmationOpen ? (
                    <>
                      <Text style={styles.errorText}>
                        Delete this draft and its uploaded documents?
                      </Text>
                      <View style={styles.choiceRow}>
                        <Pressable
                          accessibilityRole="button"
                          disabled={activeAction !== null}
                          onPress={() => void handleDeleteDraft()}
                          style={styles.dangerButton}>
                          <Text style={styles.primaryButtonText}>Confirm delete</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => setIsDeleteConfirmationOpen(false)}
                          style={styles.choiceButton}>
                          <Text style={styles.choiceText}>Cancel</Text>
                        </Pressable>
                      </View>
                    </>
                  ) : (
                    <Pressable
                      onPress={() => setIsDeleteConfirmationOpen(true)}
                      style={styles.dangerOutlineButton}>
                      <Text style={styles.dangerOutlineText}>Delete draft</Text>
                    </Pressable>
                  )}
                </View>
              )}

              {selectedApplication.status === 'pending_approval' && canUpdate && (
                <View style={styles.actionPanel}>
                  <Text style={styles.sectionTitle}>Approval</Text>
                  <Text style={styles.calculationNote}>
                    Approval creates the monthly reducing-balance schedule and enables PDF export.
                  </Text>
                  <TextInput
                    accessibilityLabel="Loan rejection reason"
                    editable={activeAction === null}
                    multiline
                    onChangeText={setRejectReason}
                    placeholder="Reason if rejecting this application"
                    placeholderTextColor={colors.muted}
                    style={[styles.input, styles.multilineInput]}
                    value={rejectReason}
                  />
                  <View style={styles.actionRow}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={activeAction !== null}
                      onPress={() => void handleApproval(true)}
                      style={[styles.primaryButton, activeAction !== null && styles.disabledButton]}>
                      {activeAction === `approve:${selectedApplication.id}` ? (
                        <ActivityIndicator color={colors.white} size="small" />
                      ) : (
                        <Text style={styles.primaryButtonText}>Approve and schedule</Text>
                      )}
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      disabled={activeAction !== null}
                      onPress={() => void handleApproval(false)}
                      style={styles.dangerButton}>
                      {activeAction === `reject:${selectedApplication.id}` ? (
                        <ActivityIndicator color={colors.white} size="small" />
                      ) : (
                        <Text style={styles.primaryButtonText}>Reject</Text>
                      )}
                    </Pressable>
                  </View>
                </View>
              )}

              {['approved', 'completed'].includes(selectedApplication.status) && (
                <View style={styles.sectionCard}>
                  <View style={styles.scheduleTitleRow}>
                    <Text style={styles.sectionTitle}>Repayment schedule</Text>
                    <Pressable
                      accessibilityRole="button"
                      disabled={activeAction !== null}
                      onPress={() => void saveLoanPdf()}
                      style={styles.smallButton}>
                      {activeAction === `pdf:${selectedApplication.id}` ? (
                        <ActivityIndicator color={colors.blue} size="small" />
                      ) : (
                        <Text style={styles.smallButtonText}>Download PDF</Text>
                      )}
                    </Pressable>
                  </View>
                  <Text style={styles.calculationNote}>
                    Each farmer pays their own monthly installment in order; the next month becomes payable after the current installment is marked paid.
                  </Text>
                  {selectedApplication.members.map((member) =>
                    renderScheduleForFarmer(member.farmerId, member.fullName),
                  )}
                </View>
              )}
            </ScrollView>
          )}
        </SafeAreaView>
      </Modal>

      <Modal
        animationType="fade"
        onRequestClose={() => setSignatureTarget(null)}
        transparent
        visible={signatureTarget !== null}>
        <View style={styles.signatureBackdrop}>
          <View style={styles.signatureModal}>
            <Text style={styles.sectionTitle}>{signatureTarget?.label}</Text>
            <LoanSignaturePad
              onCancel={() => setSignatureTarget(null)}
              onSave={(svg) => void uploadDigitalSignature(svg)}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 14, paddingBottom: 24 },
  headingRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  headingCopy: { flex: 1, gap: 4 },
  heading: { color: colors.dark, fontSize: 20, fontWeight: '800' },
  description: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  refreshButton: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  summaryRow: { flexDirection: 'row', gap: 8 },
  summaryCard: {
    flex: 1,
    gap: 4,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.white,
  },
  summaryValue: { color: colors.blue, fontSize: 18, fontWeight: '800' },
  summaryLabel: { color: colors.muted, fontSize: 10, lineHeight: 14 },
  createToggle: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 12,
    backgroundColor: colors.blue,
  },
  createToggleText: { color: colors.white, fontSize: 13, fontWeight: '700' },
  formCard: {
    gap: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    backgroundColor: colors.white,
  },
  sectionTitle: { color: colors.dark, fontSize: 15, fontWeight: '800' },
  fieldLabel: { color: colors.dark, fontSize: 12, fontWeight: '700' },
  choiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choiceButton: {
    minHeight: 38,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.white,
  },
  selectedChoiceButton: { borderColor: colors.blue, backgroundColor: '#EEF3FB' },
  choiceText: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  selectedChoiceText: { color: colors.blue, fontWeight: '800' },
  input: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.white,
    color: colors.dark,
    fontSize: 13,
  },
  multilineInput: { minHeight: 76, paddingTop: 10, textAlignVertical: 'top' },
  farmerResults: { gap: 6 },
  farmerResult: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.white,
  },
  selectedFarmerResult: { borderColor: colors.green, backgroundColor: '#F1FAF5' },
  farmerResultCopy: { gap: 3 },
  farmerName: { color: colors.dark, fontSize: 13, fontWeight: '700' },
  selectedFarmerCard: {
    gap: 8,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.background,
  },
  inputGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  inputColumn: { flex: 1, minWidth: 130, gap: 6 },
  calculationNote: { color: colors.muted, fontSize: 11, lineHeight: 17 },
  primaryButton: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: colors.blue,
  },
  primaryButtonText: { color: colors.white, fontSize: 12, fontWeight: '800' },
  disabledButton: { opacity: 0.55 },
  applicationList: { gap: 10, paddingBottom: 20 },
  statePanel: {
    minHeight: 150,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.white,
  },
  stateText: { color: colors.muted, fontSize: 12, textAlign: 'center' },
  emptyTitle: { color: colors.dark, fontSize: 14, fontWeight: '800' },
  applicationCard: {
    gap: 8,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.white,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardHeading: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  applicationTitle: { color: colors.dark, fontSize: 14, fontWeight: '800' },
  applicationAmount: { color: colors.blue, fontSize: 14, fontWeight: '800' },
  statusBadge: {
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: '#EEF3FB',
    color: colors.muted,
    fontSize: 10,
    fontWeight: '700',
  },
  pendingBadge: { backgroundColor: '#FFF5E8', color: colors.amber },
  approvedBadge: { backgroundColor: '#E9F7EF', color: colors.green },
  completedBadge: { backgroundColor: '#E9F7EF', color: colors.green },
  rejectedBadge: { backgroundColor: '#FDEDEC', color: colors.red },
  memberNames: { color: colors.dark, fontSize: 12, fontWeight: '600' },
  detailText: { color: colors.muted, fontSize: 11, lineHeight: 16 },
  errorPanel: {
    padding: 12,
    borderWidth: 1,
    borderColor: '#F4C7C3',
    borderRadius: 12,
    backgroundColor: '#FDEDEC',
  },
  errorText: { color: colors.red, fontSize: 12, lineHeight: 18 },
  modalRoot: { flex: 1, backgroundColor: colors.background },
  modalHeader: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 18,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.white,
  },
  modalHeaderCopy: { gap: 3 },
  modalTitle: { color: colors.dark, fontSize: 17, fontWeight: '800' },
  modalSubtitle: { color: colors.muted, fontSize: 11 },
  closeButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  modalContent: { gap: 12, padding: 16, paddingBottom: 32 },
  detailCard: {
    gap: 7,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.white,
  },
  detailAmount: { color: colors.blue, fontSize: 22, fontWeight: '800' },
  rejectionReason: { color: colors.red, fontSize: 12, lineHeight: 18 },
  sectionCard: {
    gap: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.white,
  },
  memberEvidence: { gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border },
  memberName: { color: colors.dark, fontSize: 13, fontWeight: '800' },
  mutedText: { color: colors.muted, fontSize: 10, lineHeight: 15 },
  evidenceRow: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  evidenceInfo: { flex: 1, minWidth: 130, gap: 3 },
  evidenceLabel: { color: colors.dark, fontSize: 11, fontWeight: '700' },
  evidenceStatus: { color: colors.muted, fontSize: 10 },
  successText: { color: colors.green, fontWeight: '700' },
  evidenceActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  smallButton: {
    minHeight: 34,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 9,
    backgroundColor: colors.white,
  },
  smallButtonText: { color: colors.blue, fontSize: 10, fontWeight: '800' },
  actionPanel: {
    gap: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.white,
  },
  dangerButton: {
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: colors.red,
  },
  dangerOutlineButton: {
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.red,
    borderRadius: 10,
  },
  dangerOutlineText: { color: colors.red, fontSize: 12, fontWeight: '700' },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  scheduleTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  schedulePanel: { gap: 10, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border },
  scheduleHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  scheduleName: { flex: 1, gap: 3 },
  linkText: { color: colors.blue, fontSize: 11, fontWeight: '800' },
  nextInstallment: { gap: 8, padding: 12, borderRadius: 12, backgroundColor: colors.background },
  paymentAmount: { color: colors.blue, fontSize: 18, fontWeight: '800' },
  paymentControls: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  referenceInput: {
    flex: 1,
    minWidth: 150,
    minHeight: 40,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 9,
    backgroundColor: colors.white,
    color: colors.dark,
    fontSize: 11,
  },
  installmentList: { maxHeight: 260 },
  installmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  installmentDetails: { flex: 1, gap: 3 },
  installmentRight: { alignItems: 'flex-end', gap: 3 },
  installmentAmount: { color: colors.dark, fontSize: 11, fontWeight: '700' },
  installmentStatus: { fontSize: 9, fontWeight: '700' },
  pendingText: { color: colors.amber },
  signatureBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 18,
    backgroundColor: 'rgba(0,0,0,0.42)',
  },
  signatureModal: {
    gap: 14,
    padding: 16,
    borderRadius: 18,
    backgroundColor: colors.background,
  },
});
