import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { denormalisedResponseEntities } from '../../util/data';
import {
  fetchAiFeatures,
  postAi,
  aiErrorMessageId,
  ebayDraftToFix,
  isEbayDraft,
} from '../../util/capeswapAi';
import { isScrollingDisabled } from '../../ducks/ui.duck';

import { LayoutSingleColumn, Page } from '../../components';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';

import EbayImportView from './EbayImportView';
import css from './CapeSwapEbayImportPage.module.css';

// The server takes files of up to 5 million characters; an eBay file of 200 listings is far
// smaller.
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const DRAFTS_SHOWN = 100;

const readFileText = file =>
  new Promise((resolve, reject) => {
    const reader = new window.FileReader();
    reader.onload = () => resolve(`${reader.result || ''}`);
    reader.onerror = () => reject(new Error('unreadable'));
    reader.readAsText(file);
  });

const looksLikeCsv = file => /\.(csv|txt)$/i.test(file?.name || '');

// An own listing => a row of the drafts list
const toDraftRow = (listing, categoryKey) => {
  const ai = listing.attributes?.privateData?.capeswapAi || {};
  return {
    id: listing.id.uuid,
    title: listing.attributes.title,
    price: listing.attributes.price || null,
    ebayPrice: ai.ebayPrice || null,
    ebayQuantity: ai.ebayQuantity || null,
    toFix: ebayDraftToFix(listing, categoryKey),
  };
};

// The seller's drafts made from an eBay file, newest first. Uses the site's own Sharetribe
// connection (the one every page uses), through the store.
const fetchEbayDrafts = categoryKey => (dispatch, getState, sdk) =>
  sdk.ownListings
    .query({
      states: ['draft'],
      perPage: DRAFTS_SHOWN,
      include: ['images'],
      'fields.image': ['variants.square-small'],
      'limit.images': 1,
    })
    .then(response => {
      const listings = denormalisedResponseEntities(response);
      const meta = response?.data?.meta || {};
      return {
        drafts: listings.filter(isEbayDraft).map(l => toDraftRow(l, categoryKey)),
        more: (meta.totalItems || 0) > listings.length,
      };
    });

/**
 * CapeSwap AI: Bring my eBay store. The seller uploads the file of active listings they
 * downloaded from eBay Seller Hub; the site's server reads it and turns each item into a
 * draft (in groups of 20). Then every draft from eBay is listed with what it still needs and a
 * button to open it. Nothing is fetched from eBay, nothing is published, and the file is not
 * kept.
 *
 * Shows only while AI_IMPORT_ENABLED is on (the server says so). Signed-in users only.
 */
export const CapeSwapEbayImportPageComponent = () => {
  const intl = useIntl();
  const config = useConfiguration();
  const dispatch = useDispatch();
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));

  const [phase, setPhase] = useState('loading');
  const [file, setFile] = useState(null);
  const [pickError, setPickError] = useState(null);
  const [readError, setReadError] = useState(null);
  const [progress, setProgress] = useState(null);
  const [readInfo, setReadInfo] = useState(null);
  const [result, setResult] = useState(null);
  const [stopped, setStopped] = useState(null);
  const [drafts, setDrafts] = useState(null);
  const [moreDrafts, setMoreDrafts] = useState(false);
  const importRef = useRef(null); // { importId, offset, batchSize, rows }
  const createdRef = useRef([]);
  const mountedRef = useRef(true);

  const categoryKey = config.categoryConfiguration?.key || 'categoryLevel';
  const fieldLabels = (config.listing?.listingFields || []).reduce(
    (labels, f) => ({ ...labels, [f.key]: f.saveConfig?.label || f.label || f.key }),
    {}
  );

  const loadDrafts = useCallback(() => {
    dispatch(fetchEbayDrafts(categoryKey))
      .then(({ drafts: found, more }) => {
        if (mountedRef.current) {
          setDrafts(found);
          setMoreDrafts(more);
        }
      })
      .catch(() => {
        // The list could not be loaded: show the drafts made on this visit instead
        if (mountedRef.current) {
          setDrafts(createdRef.current.length ? [...createdRef.current] : null);
          setMoreDrafts(false);
        }
      });
  }, [dispatch, categoryKey]);

  useEffect(() => {
    mountedRef.current = true;
    fetchAiFeatures().then(features => {
      if (!mountedRef.current) {
        return;
      }
      setPhase(features.import ? 'pick' : 'off');
      if (features.import) {
        loadDrafts();
      }
    });
    return () => {
      mountedRef.current = false;
    };
  }, [loadDrafts]);

  const onPickFile = picked => {
    setReadError(null);
    if (!looksLikeCsv(picked)) {
      setFile(null);
      setPickError('HeroDrop.ai.import.notCsv');
      return;
    }
    if (picked.size > MAX_FILE_BYTES) {
      setFile(null);
      setPickError('HeroDrop.ai.import.tooBig');
      return;
    }
    setPickError(null);
    setFile(picked);
  };

  // Turns the rows into drafts, a group at a time, from the given place in the file
  const mapFrom = async startOffset => {
    const current = importRef.current;
    let offset = startOffset;
    setPhase('working');
    setStopped(null);
    while (offset !== null && mountedRef.current) {
      setProgress({ done: offset, total: current.rows });
      const answer = await postAi('/api/ai/import/map', { importId: current.importId, offset });
      if (!mountedRef.current) {
        return;
      }
      if (!answer.ok) {
        setStopped({
          messageId: aiErrorMessageId(answer.error, 'import'),
          done: offset,
          total: current.rows,
          // A group can be tried again unless the import is gone
          canRetry: !['expired', 'limit-day', 'off', 'login'].includes(answer.error),
        });
        current.offset = offset;
        setPhase('done');
        loadDrafts();
        return;
      }
      createdRef.current = [...answer.created, ...createdRef.current];
      setResult(prev => ({
        created: (prev?.created || 0) + answer.created.length,
        skipped: [...(prev?.skipped || []), ...answer.skipped],
      }));
      offset = answer.next;
    }
    setProgress({ done: current.rows, total: current.rows });
    setPhase('done');
    loadDrafts();
  };

  const onStart = async () => {
    if (!file) {
      return;
    }
    setPhase('reading');
    setReadError(null);
    setResult({ created: 0, skipped: [] });
    setStopped(null);
    createdRef.current = [];
    let csv;
    try {
      csv = await readFileText(file);
    } catch (e) {
      setReadError('HeroDrop.ai.error.badFile');
      setPhase('pick');
      return;
    }
    const answer = await postAi('/api/ai/import/read', { csv });
    csv = null;
    if (!mountedRef.current) {
      return;
    }
    if (!answer.ok) {
      setReadError(aiErrorMessageId(answer.error, 'import'));
      setPhase('pick');
      return;
    }
    importRef.current = {
      importId: answer.importId,
      rows: answer.rows,
      batchSize: answer.batchSize,
      offset: 0,
    };
    setReadInfo({
      rows: answer.rows,
      rowsInFile: answer.rowsInFile,
      truncated: answer.truncated,
    });
    mapFrom(0);
  };

  const onRetry = () => {
    if (importRef.current) {
      mapFrom(importRef.current.offset);
    }
  };

  const onReset = () => {
    importRef.current = null;
    setFile(null);
    setPickError(null);
    setReadError(null);
    setProgress(null);
    setReadInfo(null);
    setResult(null);
    setStopped(null);
    setPhase('pick');
  };

  const title = intl.formatMessage(
    { id: 'HeroDrop.ai.import.schemaTitle' },
    { marketplaceName: config.marketplaceName }
  );

  return (
    <Page title={title} scrollingDisabled={scrollingDisabled} noIndex>
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.content}>
          <header className={css.header}>
            <h1 className={css.title}>
              <FormattedMessage id="HeroDrop.ai.import.title" />
            </h1>
            <p className={css.intro}>
              <FormattedMessage id="HeroDrop.ai.import.intro" />
            </p>
          </header>
          <EbayImportView
            phase={phase}
            file={file}
            pickError={pickError}
            readError={readError}
            progress={progress}
            readInfo={readInfo}
            result={result}
            stopped={stopped}
            drafts={drafts}
            moreDrafts={moreDrafts}
            fieldLabels={fieldLabels}
            onPickFile={onPickFile}
            onStart={onStart}
            onRetry={onRetry}
            onReset={onReset}
          />
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

const CapeSwapEbayImportPage = props => <CapeSwapEbayImportPageComponent {...props} />;

export default CapeSwapEbayImportPage;
