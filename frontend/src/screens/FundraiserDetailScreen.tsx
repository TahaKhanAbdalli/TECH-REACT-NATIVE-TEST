import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  TextInput,
  TouchableOpacity,
  Keyboard,
  RefreshControl,
  ActivityIndicator,
  Animated,
  Platform,
} from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { RouteProp, useRoute } from '@react-navigation/native';
import { api } from '../services/api';

type RootStackParamList = {
  FundraiserDetail: { fundraiserId: number };
};

type FundraiserDetailRouteProp = RouteProp<RootStackParamList, 'FundraiserDetail'>;

interface Fundraiser {
  id: number;
  title: string;
  description: string;
  goal: number;
  raised: number;
  imageUrl: string;
  createdAt: string;
  status: string;
}

interface Donation {
  id: number;
  fundraiserId: number;
  amount: number;
  donorName: string;
  message?: string;
  createdAt: string;
  anonymous: boolean;
}

interface FormErrors {
  amount?: string;
  donorName?: string;
}

export default function FundraiserDetailScreen() {
  const route = useRoute<FundraiserDetailRouteProp>();
  const { fundraiserId } = route.params;
  const queryClient = useQueryClient();

  // Form state management
  const [amount, setAmount] = useState('');
  const [donorName, setDonorName] = useState('');
  const [message, setMessage] = useState('');
  const [formErrors, setFormErrors] = useState<FormErrors>({});
  const [successMessage, setSuccessMessage] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  // Refs for automatic focus advancement between input fields
  // Allows "Next" keyboard button to jump to next field
  const donorNameRef = useRef<TextInput>(null);
  const messageRef = useRef<TextInput>(null);

  // Animated value for smooth fade in/out of success message
  const successOpacity = useState(new Animated.Value(0))[0];

  // Fetch fundraiser data
  const {
    data: fundraiserData,
    isLoading: fundraiserLoading,
    error: fundraiserError,
    refetch: refetchFundraiser,
  } = useQuery({
    queryKey: ['fundraiser', fundraiserId],
    queryFn: () => api.getFundraiser(fundraiserId),
  });

  // Fetch donations data
  const {
    data: donationsData,
    isLoading: donationsLoading,
    error: donationsError,
    refetch: refetchDonations,
  } = useQuery({
    queryKey: ['donations', fundraiserId],
    queryFn: () => api.getDonations(fundraiserId),
  });

  // Mutation for creating donations with React Query
  const createDonationMutation = useMutation({
    mutationFn: (donationData: { amount: number; donorName: string; message?: string }) =>
      api.createDonation(fundraiserId, donationData),
    onSuccess: () => {
      // Invalidate queries to refresh data across all screens
      // This updates: detail page, donations list, and main fundraisers list
      queryClient.invalidateQueries({ queryKey: ['fundraiser', fundraiserId] });
      queryClient.invalidateQueries({ queryKey: ['donations', fundraiserId] });
      queryClient.invalidateQueries({ queryKey: ['fundraisers'] }); // Updates main listing
      
      // Reset form to initial state
      setAmount('');
      setDonorName('');
      setMessage('');
      setFormErrors({});
      
      // Animate success message: fade in → wait 3s → fade out
      setSuccessMessage('Thank you! Your donation was successful.');
      Animated.sequence([
        Animated.timing(successOpacity, {
          toValue: 1,
          duration: 300,
          useNativeDriver: true, // Better performance
        }),
        Animated.delay(3000), // Show for 3 seconds
        Animated.timing(successOpacity, {
          toValue: 0,
          duration: 300,
          useNativeDriver: true,
        }),
      ]).start(() => setSuccessMessage(''));
    },
    onError: (error: any) => {
      // Extract error message from API response or use fallback
      const errorMessage = error.response?.data?.message || 'Failed to process donation';
      setFormErrors({ amount: errorMessage });
    },
  });

  const fundraiser = fundraiserData?.data;
  const donations = donationsData?.data || [];

  // Validates form inputs before submission
  // Returns true if all fields are valid, false otherwise
  const validateForm = (): boolean => {
    const errors: FormErrors = {};
    
    // Amount must be a positive number greater than 0
    if (!amount || isNaN(Number(amount)) || Number(amount) <= 0) {
      errors.amount = 'Please enter a valid amount greater than 0';
    }
    
    // Donor name is required (after trimming whitespace)
    if (!donorName.trim()) {
      errors.donorName = 'Donor name is required';
    }
    
    setFormErrors(errors);
    return Object.keys(errors).length === 0; // Valid if no errors
  };

  // Handles donation form submission
  const handleSubmit = () => {
    // Validate form first - exit early if invalid
    if (!validateForm()) {
      return;
    }
    
    // Close keyboard for better UX
    Keyboard.dismiss();
    
    // Submit donation with trimmed values
    // Message is optional - send undefined if empty
    createDonationMutation.mutate({
      amount: Number(amount),
      donorName: donorName.trim(),
      message: message.trim() || undefined,
    });
  };

  // Handles pull-to-refresh gesture
  // Refreshes both fundraiser details and donations list simultaneously
  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.all([refetchFundraiser(), refetchDonations()]);
    setRefreshing(false);
  };

  // Converts ISO timestamp to user-friendly relative time
  // Examples: "just now", "5 minutes ago", "2 hours ago", "3 days ago"
  // Falls back to date string for older donations (> 7 days)
  const formatRelativeTime = (dateString: string): string => {
    const now = new Date();
    const date = new Date(dateString);
    const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);
    
    // Less than 1 minute
    if (seconds < 60) return 'just now';
    // Less than 1 hour (3600 seconds)
    if (seconds < 3600) return `${Math.floor(seconds / 60)} minutes ago`;
    // Less than 1 day (86400 seconds)
    if (seconds < 86400) return `${Math.floor(seconds / 3600)} hours ago`;
    // Less than 1 week (604800 seconds)
    if (seconds < 604800) return `${Math.floor(seconds / 86400)} days ago`;
    // Older than 1 week - show formatted date
    return date.toLocaleDateString();
  };

  if (fundraiserLoading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#4CAF50" />
        <Text style={styles.loadingText}>Loading fundraiser...</Text>
      </View>
    );
  }

  if (fundraiserError || !fundraiser) {
    return (
      <View style={styles.centerContainer}>
        <Text style={styles.errorText}>Error loading fundraiser</Text>
        <TouchableOpacity style={styles.retryButton} onPress={() => refetchFundraiser()}>
          <Text style={styles.retryButtonText}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const progress = (fundraiser.raised / fundraiser.goal) * 100;

  return (
    <ScrollView
      style={styles.container}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} colors={['#4CAF50']} />
      }
    >
      <Image source={{ uri: fundraiser.imageUrl }} style={styles.image} />
      <View style={styles.content}>
        <Text style={styles.title}>{fundraiser.title}</Text>
        <Text style={styles.description}>{fundraiser.description}</Text>
        
        {/* Progress Section */}
        <View style={styles.progressSection}>
          <View style={styles.progressBar}>
            <View 
              style={[styles.progressFill, { width: `${Math.min(progress, 100)}%` }]} 
            />
          </View>
          <View style={styles.amountContainer}>
            <Text style={styles.raised}>
              ${fundraiser.raised.toLocaleString()}
            </Text>
            <Text style={styles.goal}>of ${fundraiser.goal.toLocaleString()} goal</Text>
          </View>
          <Text style={styles.percentage}>{Math.round(progress)}% funded</Text>
        </View>

        {/* Success Message */}
        {successMessage && (
          <Animated.View style={[styles.successMessage, { opacity: successOpacity }]}>
            <Text style={styles.successMessageText}>{successMessage}</Text>
          </Animated.View>
        )}

        {/* Task 1: Donation Form */}
        <View style={styles.formSection}>
          <Text style={styles.sectionTitle}>Make a Donation</Text>
          
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Amount *</Text>
            <View style={styles.amountInputContainer}>
              <Text style={styles.currencySymbol}>$</Text>
              <TextInput
                style={[
                  styles.input,
                  styles.amountInput,
                  formErrors.amount ? styles.inputError : null,
                ]}
                placeholder="0.00"
                keyboardType="decimal-pad"
                value={amount}
                onChangeText={(text) => {
                  // Filter input to allow only numbers and single decimal point
                  // /[^0-9.]/g removes non-numeric chars, /(\..*)\./g prevents multiple decimals
                  const cleaned = text.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
                  setAmount(cleaned);
                  // Clear error as user types
                  if (formErrors.amount) {
                    setFormErrors((prev) => ({ ...prev, amount: undefined }));
                  }
                }}
                returnKeyType="next"
                onSubmitEditing={() => donorNameRef.current?.focus()} // Auto-focus next field
                blurOnSubmit={false} // Keep keyboard open
                accessibilityLabel="Donation amount"
                accessibilityHint="Enter the amount you wish to donate"
              />
            </View>
            {formErrors.amount && (
              <Text style={styles.errorMessage}>{formErrors.amount}</Text>
            )}
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Your Name *</Text>
            <TextInput
              ref={donorNameRef}
              style={[styles.input, formErrors.donorName ? styles.inputError : null]}
              placeholder="Enter your name"
              value={donorName}
              onChangeText={(text) => {
                setDonorName(text);
                if (formErrors.donorName) {
                  setFormErrors((prev) => ({ ...prev, donorName: undefined }));
                }
              }}
              returnKeyType="next"
              onSubmitEditing={() => messageRef.current?.focus()} // Auto-focus next field
              blurOnSubmit={false} // Keep keyboard open
              accessibilityLabel="Donor name"
              accessibilityHint="Enter your name for the donation"
            />
            {formErrors.donorName && (
              <Text style={styles.errorMessage}>{formErrors.donorName}</Text>
            )}
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Message (Optional)</Text>
            <TextInput
              ref={messageRef}
              style={[styles.input, styles.messageInput]}
              placeholder="Leave a message of support"
              value={message}
              onChangeText={setMessage}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
              returnKeyType="done"
              onSubmitEditing={Keyboard.dismiss} // Close keyboard on "Done"
              blurOnSubmit={true} // Dismiss keyboard after submit
              accessibilityLabel="Donation message"
              accessibilityHint="Optionally leave a message with your donation"
            />
          </View>

          <TouchableOpacity
            style={[
              styles.submitButton,
              createDonationMutation.isPending && styles.submitButtonDisabled,
            ]}
            onPress={handleSubmit}
            disabled={createDonationMutation.isPending}
            accessibilityLabel="Submit donation"
            accessibilityRole="button"
          >
            {createDonationMutation.isPending ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.submitButtonText}>Donate ${amount || '0'}</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* Task 2: Donations List */}
        <View style={styles.donationsSection}>
          <Text style={styles.sectionTitle}>Recent Donations</Text>
          
          {donationsLoading ? (
            <View style={styles.donationsLoading}>
              <ActivityIndicator color="#4CAF50" />
              <Text style={styles.loadingText}>Loading donations...</Text>
            </View>
          ) : donationsError ? (
            <View style={styles.emptyState}>
              <Text style={styles.errorText}>Failed to load donations</Text>
              <TouchableOpacity
                style={styles.retryButton}
                onPress={() => refetchDonations()}
              >
                <Text style={styles.retryButtonText}>Retry</Text>
              </TouchableOpacity>
            </View>
          ) : donations.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyStateText}>No donations yet</Text>
              <Text style={styles.emptyStateSubtext}>Be the first to donate!</Text>
            </View>
          ) : (
            donations.map((donation: Donation) => (
              <View key={donation.id} style={styles.donationCard}>
                <View style={styles.donationHeader}>
                  <Text style={styles.donorName}>{donation.donorName}</Text>
                  <Text style={styles.donationAmount}>
                    ${donation.amount.toLocaleString()}
                  </Text>
                </View>
                {donation.message && (
                  <Text style={styles.donationMessage}>{donation.message}</Text>
                )}
                <Text style={styles.donationTime}>
                  {formatRelativeTime(donation.createdAt)}
                </Text>
              </View>
            ))
          )}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  image: {
    width: '100%',
    height: 300,
    backgroundColor: '#e0e0e0',
  },
  content: {
    padding: 16,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    marginBottom: 12,
    color: '#333',
  },
  description: {
    fontSize: 16,
    color: '#666',
    marginBottom: 24,
    lineHeight: 24,
  },
  progressSection: {
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 12,
    marginBottom: 16,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
      },
      android: {
        elevation: 3,
      },
    }),
  },
  progressBar: {
    height: 12,
    backgroundColor: '#e0e0e0',
    borderRadius: 6,
    overflow: 'hidden',
    marginBottom: 12,
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#4CAF50',
  },
  amountContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  raised: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#4CAF50',
  },
  goal: {
    fontSize: 16,
    color: '#666',
  },
  percentage: {
    fontSize: 14,
    color: '#999',
    textAlign: 'center',
  },
  loadingText: {
    marginTop: 12,
    fontSize: 16,
    color: '#666',
  },
  errorText: {
    color: '#d32f2f',
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 16,
  },
  retryButton: {
    backgroundColor: '#4CAF50',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  retryButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  successMessage: {
    backgroundColor: '#4CAF50',
    padding: 16,
    borderRadius: 12,
    marginBottom: 16,
  },
  successMessageText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  formSection: {
    backgroundColor: '#fff',
    padding: 20,
    borderRadius: 12,
    marginBottom: 24,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
      },
      android: {
        elevation: 3,
      },
    }),
  },
  sectionTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 20,
  },
  inputGroup: {
    marginBottom: 20,
  },
  inputLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    backgroundColor: '#f9f9f9',
    color: '#333',
  },
  inputError: {
    borderColor: '#d32f2f',
    backgroundColor: '#ffebee',
  },
  amountInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    backgroundColor: '#f9f9f9',
    paddingLeft: 12,
  },
  currencySymbol: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
    marginRight: 4,
  },
  amountInput: {
    flex: 1,
    borderWidth: 0,
    backgroundColor: 'transparent',
  },
  messageInput: {
    height: 80,
    paddingTop: 12,
  },
  errorMessage: {
    color: '#d32f2f',
    fontSize: 14,
    marginTop: 6,
  },
  submitButton: {
    backgroundColor: '#4CAF50',
    paddingVertical: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    minHeight: 52,
  },
  submitButtonDisabled: {
    backgroundColor: '#A5D6A7',
  },
  submitButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  donationsSection: {
    marginBottom: 24,
  },
  donationsLoading: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 40,
    backgroundColor: '#fff',
    borderRadius: 12,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  emptyStateText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#999',
    marginBottom: 8,
  },
  emptyStateSubtext: {
    fontSize: 14,
    color: '#bbb',
  },
  donationCard: {
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 12,
    marginBottom: 12,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  donationHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  donorName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    flex: 1,
  },
  donationAmount: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#4CAF50',
  },
  donationMessage: {
    fontSize: 14,
    color: '#666',
    marginBottom: 8,
    lineHeight: 20,
  },
  donationTime: {
    fontSize: 12,
    color: '#999',
  },
});
